import express from 'express';
import { all, get, run, transaction } from '../db/index.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { calculateLoan } from '../utils/interest.js';
import {
  generateLoanRef,
  generateTxnCode,
  logAudit,
  sendNotification,
  syncLoanSchedule,
} from '../utils/services.js';

const router = express.Router();

// Live interest & schedule preview
router.post('/preview', requireAuth, (req, res) => {
  try {
    const calc = calculateLoan(req.body || {});
    res.json(calc);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Calculation failed' });
  }
});

// List loans
router.get('/', requireAuth, (req, res) => {
  const { search = '', status = '', customer_id = '', method = '' } = req.query;
  const where = [];
  const params = [];

  if (req.user.role === 'customer') {
    where.push('l.customer_id = ?');
    params.push(req.user.customer_id);
  } else if (customer_id) {
    where.push('l.customer_id = ?');
    params.push(Number(customer_id));
  }

  if (status) {
    where.push('l.status = ?');
    params.push(status);
  }
  if (method) {
    where.push('l.interest_method = ?');
    params.push(method);
  }
  if (search) {
    where.push('(l.loan_ref LIKE ? OR c.full_name LIKE ? OR c.customer_code LIKE ? OR c.mobile LIKE ?)');
    const s = `%${search.trim()}%`;
    params.push(s, s, s, s);
  }

  const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = all(
    `SELECT l.*, c.full_name AS customer_name, c.customer_code, c.mobile AS customer_mobile
     FROM loans l
     JOIN customers c ON c.id = l.customer_id
     ${sqlWhere}
     ORDER BY l.id DESC`,
    params
  );
  res.json(rows);
});

// Single loan detail with schedule and ledger
router.get('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const loan = get(
    `SELECT l.*, c.full_name AS customer_name, c.customer_code, c.mobile AS customer_mobile,
            c.email AS customer_email, c.address AS customer_address, c.id_type, c.id_number_masked,
            c.user_id AS customer_user_id
     FROM loans l
     JOIN customers c ON c.id = l.customer_id
     WHERE l.id = ?`,
    [id]
  );
  if (!loan) return res.status(404).json({ error: 'Loan not found' });
  if (req.user.role === 'customer' && req.user.customer_id !== loan.customer_id) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const schedule = all(
    'SELECT * FROM repayment_schedules WHERE loan_id = ? ORDER BY installment_no ASC',
    [id]
  );
  const transactions = all(
    `SELECT t.*, u.name AS recorded_by_name
     FROM transactions t
     LEFT JOIN users u ON u.id = t.recorded_by
     WHERE t.loan_id = ?
     ORDER BY t.txn_date DESC, t.id DESC`,
    [id]
  );

  res.json({ loan, schedule, transactions });
});

// Create loan
router.post('/', requireAuth, requireRoles('admin', 'staff'), (req, res) => {
  const {
    customer_id,
    principal_amount,
    interest_rate,
    interest_method = 'reducing_balance',
    duration_value,
    duration_unit = 'months',
    repayment_frequency = 'monthly',
    disbursement_date,
    processing_fee = 0,
    notes = '',
    terms_text = '',
    initial_status = 'pending',
    payment_method = 'bank_transfer',
    reference_no = '',
  } = req.body || {};

  const customer = get('SELECT * FROM customers WHERE id = ?', [Number(customer_id)]);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  if (Number(principal_amount) <= 0) {
    return res.status(400).json({ error: 'Loan amount must be greater than zero' });
  }

  const disbDate = disbursement_date || new Date().toISOString().slice(0, 10);
  const calc = calculateLoan({
    principal_amount,
    interest_rate,
    interest_method,
    duration_value,
    duration_unit,
    repayment_frequency,
    disbursement_date: disbDate,
    processing_fee,
  });

  // Staff can only create pending loans unless approved by admin
  let targetStatus = initial_status;
  if (req.user.role !== 'admin' && ['approved', 'active'].includes(targetStatus)) {
    targetStatus = 'pending';
  }
  const shouldDisburse = targetStatus === 'active';
  const loanRef = generateLoanRef();

  const createdLoan = transaction(() => {
    const lRes = run(
      `INSERT INTO loans (
        loan_ref, customer_id, principal_amount, interest_rate, interest_method,
        duration_value, duration_unit, repayment_frequency, disbursement_date, maturity_date,
        processing_fee, total_interest, total_payable, installment_amount, total_installments,
        paid_principal, paid_interest, paid_fees, total_paid,
        outstanding_principal, outstanding_interest, outstanding_fees, total_outstanding,
        status, terms_locked, notes, terms_text, approved_by, approved_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        loanRef,
        customer.id,
        calc.principal_amount,
        calc.interest_rate,
        calc.interest_method,
        calc.duration_value,
        calc.duration_unit,
        calc.repayment_frequency,
        disbDate,
        calc.maturity_date,
        calc.processing_fee,
        calc.total_interest,
        calc.total_payable,
        calc.installment_amount,
        calc.total_installments,
        calc.principal_amount,
        calc.total_interest,
        calc.processing_fee,
        calc.total_payable,
        targetStatus,
        shouldDisburse ? 1 : 0,
        notes,
        terms_text || 'Standard CashFlow lending agreement terms apply.',
        ['approved', 'active'].includes(targetStatus) ? req.user.id : null,
        ['approved', 'active'].includes(targetStatus) ? new Date().toISOString() : null,
        req.user.id,
      ]
    );
    const loanId = Number(lRes.lastInsertRowid);

    for (const s of calc.schedule) {
      run(
        `INSERT INTO repayment_schedules (loan_id, installment_no, due_date, principal_due, interest_due, fee_due, total_due, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [loanId, s.installment_no, s.due_date, s.principal_due, s.interest_due, s.fee_due, s.total_due]
      );
    }

    if (shouldDisburse) {
      run(
        `INSERT INTO transactions (txn_code, customer_id, loan_id, txn_date, amount, principal_component, interest_component, fee_component, txn_type, payment_method, status, reference_no, recorded_by, description)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'disbursement', ?, 'completed', ?, ?, ?)`,
        [
          generateTxnCode(),
          customer.id,
          loanId,
          `${disbDate} ${new Date().toTimeString().slice(0, 8)}`,
          calc.principal_amount,
          calc.principal_amount,
          calc.processing_fee,
          payment_method,
          reference_no || `DISB-${loanRef}`,
          req.user.id,
          `Loan disbursement for ${loanRef}`,
        ]
      );
      syncLoanSchedule(loanId);
    }

    return get('SELECT * FROM loans WHERE id = ?', [loanId]);
  });

  logAudit({
    req,
    action: 'LOAN_CREATED',
    entityType: 'loan',
    entityId: createdLoan.id,
    details: { loan_ref: createdLoan.loan_ref, amount: createdLoan.principal_amount, status: createdLoan.status },
  });

  if (customer.user_id && shouldDisburse) {
    sendNotification({
      userId: customer.user_id,
      customerId: customer.id,
      loanId: createdLoan.id,
      title: 'Loan Activated & Disbursed',
      message: `Your loan ${loanRef} of ₹${calc.principal_amount.toLocaleString('en-IN')} has been disbursed.`,
      type: 'loan_approved',
      channels: ['in_app', 'sms'],
    });
  }

  res.status(201).json(createdLoan);
});

// Status transitions: approve, disburse, reject, cancel
router.post('/:id/action', requireAuth, requireRoles('admin', 'staff'), (req, res) => {
  const id = Number(req.params.id);
  const { action, payment_method = 'bank_transfer', reference_no = '', notes = '' } = req.body || {};
  const loan = get(
    `SELECT l.*, c.user_id AS customer_user_id, c.full_name AS customer_name
     FROM loans l JOIN customers c ON c.id = l.customer_id WHERE l.id = ?`,
    [id]
  );
  if (!loan) return res.status(404).json({ error: 'Loan not found' });

  if (['approve', 'disburse', 'reject'].includes(action) && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only Admin can approve, disburse, or reject loans' });
  }

  if (action === 'approve') {
    if (loan.status !== 'pending') {
      return res.status(400).json({ error: 'Only pending loans can be approved' });
    }
    run(
      `UPDATE loans SET status = 'approved', approved_by = ?, approved_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`,
      [req.user.id, id]
    );
    if (loan.customer_user_id) {
      sendNotification({
        userId: loan.customer_user_id,
        customerId: loan.customer_id,
        loanId: id,
        title: 'Loan Approved',
        message: `Congratulations ${loan.customer_name}! Your loan ${loan.loan_ref} has been approved.`,
        type: 'loan_approved',
        channels: ['in_app', 'sms', 'email'],
      });
    }
  } else if (action === 'disburse') {
    if (!['pending', 'approved'].includes(loan.status)) {
      return res.status(400).json({ error: 'Loan must be pending or approved to disburse' });
    }
    transaction(() => {
      run(
        `UPDATE loans SET status = 'active', terms_locked = 1, approved_by = COALESCE(approved_by, ?),
         approved_at = COALESCE(approved_at, datetime('now')), updated_at = datetime('now') WHERE id = ?`,
        [req.user.id, id]
      );
      run(
        `INSERT INTO transactions (txn_code, customer_id, loan_id, txn_date, amount, principal_component, interest_component, fee_component, txn_type, payment_method, status, reference_no, recorded_by, description)
         VALUES (?, ?, ?, datetime('now'), ?, ?, 0, ?, 'disbursement', ?, 'completed', ?, ?, ?)`,
        [
          generateTxnCode(),
          loan.customer_id,
          id,
          loan.principal_amount,
          loan.principal_amount,
          loan.processing_fee,
          payment_method,
          reference_no || `DISB-${loan.loan_ref}`,
          req.user.id,
          notes || `Disbursement of ${loan.loan_ref}`,
        ]
      );
      syncLoanSchedule(id);
    });
    if (loan.customer_user_id) {
      sendNotification({
        userId: loan.customer_user_id,
        customerId: loan.customer_id,
        loanId: id,
        title: 'Loan Disbursed',
        message: `Loan ${loan.loan_ref} (₹${loan.principal_amount.toLocaleString('en-IN')}) has been disbursed.`,
        type: 'loan_disbursed',
        channels: ['in_app', 'sms'],
      });
    }
  } else if (action === 'reject') {
    if (!['pending', 'approved'].includes(loan.status)) {
      return res.status(400).json({ error: 'Cannot reject an active or closed loan' });
    }
    run(`UPDATE loans SET status = 'rejected', notes = COALESCE(notes,'') || ?, updated_at = datetime('now') WHERE id = ?`, [
      notes ? `\nRejected: ${notes}` : '',
      id,
    ]);
  } else if (action === 'cancel') {
    if (!['pending', 'approved'].includes(loan.status)) {
      return res.status(400).json({ error: 'Cannot cancel a disbursed loan' });
    }
    run(`UPDATE loans SET status = 'cancelled', notes = COALESCE(notes,'') || ?, updated_at = datetime('now') WHERE id = ?`, [
      notes ? `\nCancelled: ${notes}` : '',
      id,
    ]);
  } else {
    return res.status(400).json({ error: 'Unknown action' });
  }

  logAudit({
    req,
    action: `LOAN_${action.toUpperCase()}`,
    entityType: 'loan',
    entityId: id,
    details: { loan_ref: loan.loan_ref, notes },
  });

  res.json(get('SELECT * FROM loans WHERE id = ?', [id]));
});

export default router;

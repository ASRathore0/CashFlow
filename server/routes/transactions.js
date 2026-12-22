import express from 'express';
import { all, get, run, transaction } from '../db/index.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { allocatePayment, round2 } from '../utils/interest.js';
import {
  generateTxnCode,
  logAudit,
  recalcLoanBalancesFromLedger,
  sendNotification,
} from '../utils/services.js';

const router = express.Router();

// List transactions with search & filters
router.get('/', requireAuth, (req, res) => {
  const {
    search = '',
    txn_type = '',
    payment_method = '',
    status = '',
    customer_id = '',
    loan_id = '',
    from = '',
    to = '',
  } = req.query;

  const where = [];
  const params = [];

  if (req.user.role === 'customer') {
    where.push('t.customer_id = ?');
    params.push(req.user.customer_id);
  } else if (customer_id) {
    where.push('t.customer_id = ?');
    params.push(Number(customer_id));
  }

  if (loan_id) {
    where.push('t.loan_id = ?');
    params.push(Number(loan_id));
  }
  if (txn_type) {
    where.push('t.txn_type = ?');
    params.push(txn_type);
  }
  if (payment_method) {
    where.push('t.payment_method = ?');
    params.push(payment_method);
  }
  if (status) {
    where.push('t.status = ?');
    params.push(status);
  }
  if (from) {
    where.push('substr(t.txn_date, 1, 10) >= ?');
    params.push(from);
  }
  if (to) {
    where.push('substr(t.txn_date, 1, 10) <= ?');
    params.push(to);
  }
  if (search) {
    where.push(
      '(t.txn_code LIKE ? OR l.loan_ref LIKE ? OR c.full_name LIKE ? OR c.customer_code LIKE ? OR t.reference_no LIKE ?)'
    );
    const s = `%${search.trim()}%`;
    params.push(s, s, s, s, s);
  }

  const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = all(
    `SELECT t.*, c.full_name AS customer_name, c.customer_code, c.mobile AS customer_mobile,
            l.loan_ref, u.name AS recorded_by_name
     FROM transactions t
     JOIN customers c ON c.id = t.customer_id
     JOIN loans l ON l.id = t.loan_id
     LEFT JOIN users u ON u.id = t.recorded_by
     ${sqlWhere}
     ORDER BY t.txn_date DESC, t.id DESC`,
    params
  );
  res.json(rows);
});

// Single transaction receipt details
router.get('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const txn = get(
    `SELECT t.*, c.full_name AS customer_name, c.customer_code, c.mobile AS customer_mobile,
            c.address AS customer_address, c.email AS customer_email,
            l.loan_ref, l.principal_amount, l.interest_rate, l.interest_method,
            l.total_payable, l.total_paid, l.total_outstanding,
            u.name AS recorded_by_name
     FROM transactions t
     JOIN customers c ON c.id = t.customer_id
     JOIN loans l ON l.id = t.loan_id
     LEFT JOIN users u ON u.id = t.recorded_by
     WHERE t.id = ?`,
    [id]
  );
  if (!txn) return res.status(404).json({ error: 'Transaction not found' });
  if (req.user.role === 'customer' && req.user.customer_id !== txn.customer_id) {
    return res.status(403).json({ error: 'Access denied' });
  }
  res.json(txn);
});

// Record repayment / charge
router.post('/', requireAuth, requireRoles('admin', 'staff'), (req, res) => {
  const {
    loan_id,
    amount,
    txn_type = 'partial_repayment',
    payment_method = 'cash',
    txn_date,
    reference_no = '',
    description = '',
    idempotency_key = null,
    manual_principal = null,
    manual_interest = null,
    manual_fee = null,
  } = req.body || {};

  if (idempotency_key) {
    const dup = get('SELECT id, txn_code FROM transactions WHERE idempotency_key = ?', [
      idempotency_key,
    ]);
    if (dup) {
      return res.status(409).json({ error: 'Duplicate transaction prevented', existing: dup });
    }
  }

  const loan = get(
    `SELECT l.*, c.user_id AS customer_user_id, c.full_name AS customer_name
     FROM loans l JOIN customers c ON c.id = l.customer_id WHERE l.id = ?`,
    [Number(loan_id)]
  );
  if (!loan) return res.status(404).json({ error: 'Loan not found' });

  const amt = round2(Number(amount));
  if (!amt || amt <= 0) {
    return res.status(400).json({ error: 'Transaction amount must be greater than zero' });
  }

  if (
    txn_type !== 'additional_charge' &&
    !['active', 'partially_paid', 'overdue'].includes(loan.status)
  ) {
    return res.status(400).json({ error: `Cannot record repayment on a ${loan.status} loan` });
  }

  const allowedTypes = [
    'principal_repayment',
    'interest_payment',
    'partial_repayment',
    'full_settlement',
    'additional_charge',
  ];
  if (!allowedTypes.includes(txn_type)) {
    return res.status(400).json({ error: 'Invalid transaction type' });
  }

  let principalComp = 0;
  let interestComp = 0;
  let feeComp = 0;

  if (txn_type === 'additional_charge') {
    feeComp = amt;
  } else if (manual_principal !== null || manual_interest !== null || manual_fee !== null) {
    principalComp = round2(Number(manual_principal) || 0);
    interestComp = round2(Number(manual_interest) || 0);
    feeComp = round2(Number(manual_fee) || 0);
    if (Math.abs(principalComp + interestComp + feeComp - amt) > 0.05) {
      return res.status(400).json({
        error: 'Manual allocation components must sum up to the total payment amount',
      });
    }
  } else {
    const alloc = allocatePayment(loan, amt, txn_type);
    if (alloc.excess > 0.05) {
      return res.status(400).json({
        error: `Amount exceeds applicable balance by ₹${alloc.excess.toFixed(2)}. Maximum due is ₹${(
          amt - alloc.excess
        ).toFixed(2)}.`,
      });
    }
    principalComp = alloc.principal;
    interestComp = alloc.interest;
    feeComp = alloc.fee;
  }

  const dateVal = txn_date
    ? txn_date.length === 10
      ? `${txn_date} ${new Date().toTimeString().slice(0, 8)}`
      : txn_date
    : new Date().toISOString().slice(0, 19).replace('T', ' ');

  const txnCode = generateTxnCode();

  const { createdTxn, updatedLoan } = transaction(() => {
    const tRes = run(
      `INSERT INTO transactions (
        txn_code, customer_id, loan_id, txn_date, amount,
        principal_component, interest_component, fee_component,
        txn_type, payment_method, status, reference_no, idempotency_key,
        recorded_by, description
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?)`,
      [
        txnCode,
        loan.customer_id,
        loan.id,
        dateVal,
        amt,
        principalComp,
        interestComp,
        feeComp,
        txn_type,
        payment_method,
        reference_no || null,
        idempotency_key || null,
        req.user.id,
        description || `${txn_type.replace(/_/g, ' ')} for ${loan.loan_ref}`,
      ]
    );
    const updated = recalcLoanBalancesFromLedger(loan.id);
    const created = get('SELECT * FROM transactions WHERE id = ?', [Number(tRes.lastInsertRowid)]);
    return { createdTxn: created, updatedLoan: updated };
  });

  logAudit({
    req,
    action: 'TRANSACTION_RECORDED',
    entityType: 'transaction',
    entityId: createdTxn.id,
    details: {
      txn_code: txnCode,
      loan_ref: loan.loan_ref,
      txn_type,
      amount: amt,
      principal: principalComp,
      interest: interestComp,
      fee: feeComp,
    },
  });

  if (loan.customer_user_id && txn_type !== 'additional_charge') {
    sendNotification({
      userId: loan.customer_user_id,
      customerId: loan.customer_id,
      loanId: loan.id,
      title: updatedLoan.status === 'completed' ? 'Loan Completed & Closed!' : 'Payment Received',
      message:
        updatedLoan.status === 'completed'
          ? `Congratulations! Payment of ₹${amt.toLocaleString('en-IN')} (${txnCode}) settled loan ${loan.loan_ref}.`
          : `We received ₹${amt.toLocaleString('en-IN')} for ${loan.loan_ref} (${txnCode}). Remaining balance: ₹${updatedLoan.total_outstanding.toLocaleString('en-IN')}.`,
      type: updatedLoan.status === 'completed' ? 'loan_completed' : 'payment_received',
      channels: ['in_app', 'sms'],
    });
  }

  res.status(201).json({ transaction: createdTxn, loan: updatedLoan });
});

// Reversal entry (Admin only — financial records are never deleted)
router.post('/:id/reverse', requireAuth, requireRoles('admin'), (req, res) => {
  const id = Number(req.params.id);
  const { reason = 'Reversal entry by administrator' } = req.body || {};
  const original = get('SELECT * FROM transactions WHERE id = ?', [id]);
  if (!original) return res.status(404).json({ error: 'Transaction not found' });
  if (original.is_reversed || original.status === 'reversed') {
    return res.status(400).json({ error: 'Transaction is already reversed' });
  }
  if (original.txn_type === 'refund_reversal') {
    return res.status(400).json({ error: 'Cannot reverse a reversal entry' });
  }
  if (original.txn_type === 'disbursement') {
    return res.status(400).json({ error: 'Disbursement entries cannot be reversed directly' });
  }

  const revCode = generateTxnCode();
  const { reversalTxn, updatedLoan } = transaction(() => {
    run(`UPDATE transactions SET is_reversed = 1, status = 'reversed' WHERE id = ?`, [id]);
    const rRes = run(
      `INSERT INTO transactions (
        txn_code, customer_id, loan_id, txn_date, amount,
        principal_component, interest_component, fee_component,
        txn_type, payment_method, status, reference_no, reversal_of_id,
        recorded_by, description
      ) VALUES (?, ?, ?, datetime('now'), ?, ?, ?, ?, 'refund_reversal', ?, 'completed', ?, ?, ?, ?)`,
      [
        revCode,
        original.customer_id,
        original.loan_id,
        original.amount,
        -original.principal_component,
        -original.interest_component,
        -original.fee_component,
        original.payment_method,
        `REV-${original.txn_code}`,
        original.id,
        req.user.id,
        `Reversal of ${original.txn_code}: ${reason}`,
      ]
    );
    const updated = recalcLoanBalancesFromLedger(original.loan_id);
    const created = get('SELECT * FROM transactions WHERE id = ?', [Number(rRes.lastInsertRowid)]);
    return { reversalTxn: created, updatedLoan: updated };
  });

  logAudit({
    req,
    action: 'TRANSACTION_REVERSED',
    entityType: 'transaction',
    entityId: id,
    details: { original_txn: original.txn_code, reversal_txn: revCode, reason },
  });

  res.status(201).json({ reversal: reversalTxn, loan: updatedLoan });
});

// Explicitly block DELETE on financial ledger
router.delete('/:id', requireAuth, (req, res) => {
  return res.status(405).json({
    error:
      'Financial ledger records are immutable and cannot be permanently deleted. Use a reversal entry instead.',
  });
});

export default router;

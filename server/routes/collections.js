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

// Collection dashboard summary & queues
router.get('/summary', requireAuth, requireRoles('admin', 'staff'), (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);

  const todayExpected = get(
    `SELECT COALESCE(SUM(s.total_due - s.paid_amount), 0) AS amount, COUNT(*) AS count
     FROM repayment_schedules s
     JOIN loans l ON l.id = s.loan_id
     WHERE l.status IN ('active','partially_paid','overdue')
       AND s.due_date = ? AND s.status != 'paid'`,
    [today]
  );

  const todayActual = get(
    `SELECT COALESCE(SUM(amount), 0) AS amount, COUNT(*) AS count
     FROM transactions
     WHERE substr(txn_date, 1, 10) = ? AND status = 'completed' AND is_reversed = 0
       AND txn_type IN ('principal_repayment','interest_payment','partial_repayment','full_settlement')`,
    [today]
  );

  const pendingTotal = get(
    `SELECT COALESCE(SUM(s.total_due - s.paid_amount), 0) AS amount, COUNT(*) AS count
     FROM repayment_schedules s
     JOIN loans l ON l.id = s.loan_id
     WHERE l.status IN ('active','partially_paid','overdue')
       AND s.due_date >= ? AND s.status IN ('pending','partial')`,
    [today]
  );

  const overdueTotal = get(
    `SELECT COALESCE(SUM(s.total_due - s.paid_amount), 0) AS amount, COUNT(*) AS count
     FROM repayment_schedules s
     JOIN loans l ON l.id = s.loan_id
     WHERE l.status IN ('active','partially_paid','overdue')
       AND s.status = 'overdue'`
  );

  const monthlyActual = get(
    `SELECT COALESCE(SUM(amount), 0) AS amount, COALESCE(SUM(interest_component), 0) AS interest,
            COALESCE(SUM(principal_component), 0) AS principal
     FROM transactions
     WHERE substr(txn_date, 1, 7) = ? AND status = 'completed' AND is_reversed = 0
       AND txn_type IN ('principal_repayment','interest_payment','partial_repayment','full_settlement')`,
    [monthPrefix]
  );

  const upcoming = all(
    `SELECT s.*, l.loan_ref, l.customer_id, c.full_name AS customer_name, c.mobile AS customer_mobile, c.customer_code
     FROM repayment_schedules s
     JOIN loans l ON l.id = s.loan_id
     JOIN customers c ON c.id = l.customer_id
     WHERE l.status IN ('active','partially_paid','overdue')
       AND s.status IN ('pending','partial') AND s.due_date >= ?
     ORDER BY s.due_date ASC
     LIMIT 30`,
    [today]
  );

  const overdue = all(
    `SELECT s.*, l.loan_ref, l.customer_id, c.full_name AS customer_name, c.mobile AS customer_mobile, c.customer_code
     FROM repayment_schedules s
     JOIN loans l ON l.id = s.loan_id
     JOIN customers c ON c.id = l.customer_id
     WHERE l.status IN ('active','partially_paid','overdue')
       AND s.status = 'overdue'
     ORDER BY s.due_date ASC`
  );

  res.json({
    metrics: {
      today_expected: round2(todayExpected.amount),
      today_expected_count: todayExpected.count,
      today_actual: round2(todayActual.amount),
      today_actual_count: todayActual.count,
      pending_amount: round2(pendingTotal.amount),
      pending_count: pendingTotal.count,
      overdue_amount: round2(overdueTotal.amount),
      overdue_count: overdueTotal.count,
      monthly_collected: round2(monthlyActual.amount),
      monthly_principal: round2(monthlyActual.principal),
      monthly_interest: round2(monthlyActual.interest),
    },
    upcoming,
    overdue,
  });
});

// List customer payment requests
router.get('/requests', requireAuth, (req, res) => {
  const { status = '' } = req.query;
  const where = [];
  const params = [];
  if (req.user.role === 'customer') {
    where.push('pr.customer_id = ?');
    params.push(req.user.customer_id);
  }
  if (status) {
    where.push('pr.status = ?');
    params.push(status);
  }
  const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = all(
    `SELECT pr.*, c.full_name AS customer_name, c.customer_code, c.mobile AS customer_mobile,
            l.loan_ref, l.total_outstanding
     FROM payment_requests pr
     JOIN customers c ON c.id = pr.customer_id
     JOIN loans l ON l.id = pr.loan_id
     ${sqlWhere}
     ORDER BY pr.id DESC`,
    params
  );
  res.json(rows);
});

// Customer submits payment confirmation request
router.post('/requests', requireAuth, requireRoles('customer'), (req, res) => {
  const { loan_id, amount, payment_method = 'upi', reference_no = '', payment_date, notes = '' } =
    req.body || {};
  const loan = get('SELECT * FROM loans WHERE id = ? AND customer_id = ?', [
    Number(loan_id),
    req.user.customer_id,
  ]);
  if (!loan) return res.status(404).json({ error: 'Loan not found' });
  const amt = round2(Number(amount));
  if (!amt || amt <= 0) return res.status(400).json({ error: 'Enter a valid payment amount' });

  const result = run(
    `INSERT INTO payment_requests (customer_id, loan_id, amount, payment_method, reference_no, payment_date, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      req.user.customer_id,
      loan.id,
      amt,
      payment_method,
      reference_no || null,
      payment_date || new Date().toISOString().slice(0, 10),
      notes || null,
    ]
  );

  // Notify admins
  const admins = all(`SELECT id FROM users WHERE role = 'admin' AND status = 'active'`);
  for (const a of admins) {
    sendNotification({
      userId: a.id,
      customerId: req.user.customer_id,
      loanId: loan.id,
      title: 'New Payment Request',
      message: `${req.user.name} submitted a repayment confirmation of ₹${amt.toLocaleString('en-IN')} for ${loan.loan_ref}.`,
      type: 'payment_request',
      channels: ['in_app'],
    });
  }

  res.status(201).json(get('SELECT * FROM payment_requests WHERE id = ?', [Number(result.lastInsertRowid)]));
});

// Approve or reject payment request (admin/staff)
router.post('/requests/:id/review', requireAuth, requireRoles('admin', 'staff'), (req, res) => {
  const id = Number(req.params.id);
  const { action, review_notes = '' } = req.body || {};
  const pr = get(
    `SELECT pr.*, c.user_id AS customer_user_id, l.loan_ref, l.outstanding_principal, l.outstanding_interest, l.outstanding_fees
     FROM payment_requests pr
     JOIN customers c ON c.id = pr.customer_id
     JOIN loans l ON l.id = pr.loan_id
     WHERE pr.id = ?`,
    [id]
  );
  if (!pr) return res.status(404).json({ error: 'Payment request not found' });
  if (pr.status !== 'pending') {
    return res.status(400).json({ error: 'Payment request already reviewed' });
  }

  if (action === 'approve') {
    const alloc = allocatePayment(pr, pr.amount, 'partial_repayment');
    const txnCode = generateTxnCode();
    transaction(() => {
      const tRes = run(
        `INSERT INTO transactions (
          txn_code, customer_id, loan_id, txn_date, amount,
          principal_component, interest_component, fee_component,
          txn_type, payment_method, status, reference_no, recorded_by, description
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'partial_repayment', ?, 'completed', ?, ?, ?)`,
        [
          txnCode,
          pr.customer_id,
          pr.loan_id,
          `${pr.payment_date} ${new Date().toTimeString().slice(0, 8)}`,
          pr.amount,
          alloc.principal,
          alloc.interest,
          alloc.fee,
          pr.payment_method,
          pr.reference_no || null,
          req.user.id,
          `Approved customer payment request #${pr.id}`,
        ]
      );
      run(
        `UPDATE payment_requests SET status = 'approved', reviewed_by = ?, review_notes = ?, reviewed_at = datetime('now'), linked_txn_id = ? WHERE id = ?`,
        [req.user.id, review_notes, Number(tRes.lastInsertRowid), id]
      );
      recalcLoanBalancesFromLedger(pr.loan_id);
    });
    if (pr.customer_user_id) {
      sendNotification({
        userId: pr.customer_user_id,
        customerId: pr.customer_id,
        loanId: pr.loan_id,
        title: 'Payment Request Approved',
        message: `Your payment of ₹${pr.amount.toLocaleString('en-IN')} for ${pr.loan_ref} has been verified (${txnCode}).`,
        type: 'payment_received',
        channels: ['in_app', 'sms'],
      });
    }
  } else if (action === 'reject') {
    run(
      `UPDATE payment_requests SET status = 'rejected', reviewed_by = ?, review_notes = ?, reviewed_at = datetime('now') WHERE id = ?`,
      [req.user.id, review_notes, id]
    );
    if (pr.customer_user_id) {
      sendNotification({
        userId: pr.customer_user_id,
        customerId: pr.customer_id,
        loanId: pr.loan_id,
        title: 'Payment Request Rejected',
        message: `Your payment confirmation of ₹${pr.amount.toLocaleString('en-IN')} for ${pr.loan_ref} was declined. ${review_notes}`,
        type: 'warning',
        channels: ['in_app'],
      });
    }
  } else {
    return res.status(400).json({ error: 'Invalid action' });
  }

  logAudit({
    req,
    action: `PAYMENT_REQUEST_${action.toUpperCase()}`,
    entityType: 'payment_request',
    entityId: id,
    details: { loan_ref: pr.loan_ref, amount: pr.amount },
  });

  res.json(get('SELECT * FROM payment_requests WHERE id = ?', [id]));
});

export default router;

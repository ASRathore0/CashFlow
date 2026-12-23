import express from 'express';
import crypto from 'node:crypto';
import { all, get, run, transaction, getSetting } from '../db/index.js';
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

// ---- Customer Self-Repayment (Online Checkout + Razorpay-Ready) ----
function hasRazorpay() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

router.get('/payment-config', requireAuth, (req, res) => {
  const ent = getSetting('enterprise', {});
  res.json({
    razorpay_enabled: hasRazorpay(),
    razorpay_key_id: hasRazorpay() ? process.env.RAZORPAY_KEY_ID : null,
    upi_id: process.env.UPI_ID || 'cashflow@upi',
    payee_name: ent.name || 'CashFlow',
    demo_instant_pay: !hasRazorpay(),
  });
});

router.post('/self-pay/initiate', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    const { loan_id, amount } = req.body || {};
    const loan = get('SELECT * FROM loans WHERE id = ? AND customer_id = ?', [
      Number(loan_id),
      req.user.customer_id,
    ]);
    if (!loan) return res.status(404).json({ error: 'Loan not found' });
    if (!['active', 'partially_paid', 'overdue'].includes(loan.status)) {
      return res.status(400).json({ error: `This loan is ${loan.status} and cannot accept payments.` });
    }
    const amt = round2(Number(amount));
    if (!amt || amt <= 0) return res.status(400).json({ error: 'Enter a valid amount greater than ₹0' });
    if (amt > round2(loan.total_outstanding) + 0.05) {
      return res.status(400).json({
        error: `Amount exceeds your remaining balance of ₹${round2(loan.total_outstanding).toLocaleString('en-IN')}.`,
      });
    }

    const alloc = allocatePayment(loan, amt, amt >= round2(loan.total_outstanding) - 0.05 ? 'full_settlement' : 'partial_repayment');

    if (hasRazorpay()) {
      const auth = Buffer.from(
        `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
      ).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(amt * 100),
          currency: 'INR',
          receipt: `${loan.loan_ref}-${Date.now()}`,
          notes: { loan_id: String(loan.id), customer_id: String(req.user.customer_id) },
        }),
      });
      const order = await rzpRes.json().catch(() => ({}));
      if (!rzpRes.ok || !order.id) {
        throw new Error(order.error?.description || 'Failed to create Razorpay order');
      }
      return res.json({
        mode: 'razorpay',
        order_id: order.id,
        amount: amt,
        amount_paise: order.amount,
        currency: 'INR',
        key_id: process.env.RAZORPAY_KEY_ID,
        allocation: alloc,
      });
    }

    const orderId = `CFPAY-${loan.id}-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    return res.json({
      mode: 'instant',
      order_id: orderId,
      amount: amt,
      currency: 'INR',
      allocation: alloc,
    });
  } catch (err) {
    console.error('Self-pay initiate error:', err);
    res.status(500).json({ error: err.message || 'Could not initiate payment' });
  }
});

router.post('/self-pay/verify', requireAuth, requireRoles('customer'), (req, res) => {
  const {
    loan_id,
    amount,
    payment_method = 'upi',
    order_id,
    payment_id,
    signature,
    upi_vpa = '',
    mode = 'instant',
  } = req.body || {};

  const loan = get(
    `SELECT l.*, c.full_name AS customer_name, c.customer_code, c.mobile AS customer_mobile
     FROM loans l JOIN customers c ON c.id = l.customer_id
     WHERE l.id = ? AND l.customer_id = ?`,
    [Number(loan_id), req.user.customer_id]
  );
  if (!loan) return res.status(404).json({ error: 'Loan not found' });
  if (!['active', 'partially_paid', 'overdue'].includes(loan.status)) {
    return res.status(400).json({ error: `Loan is already ${loan.status}` });
  }

  const amt = round2(Number(amount));
  if (!amt || amt <= 0) return res.status(400).json({ error: 'Invalid payment amount' });
  if (amt > round2(loan.total_outstanding) + 0.05) {
    return res.status(400).json({ error: 'Amount exceeds remaining loan balance' });
  }

  if (mode === 'razorpay' || hasRazorpay()) {
    if (!order_id || !payment_id || !signature) {
      return res.status(400).json({ error: 'Missing Razorpay payment signature' });
    }
    const expected = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${order_id}|${payment_id}`)
      .digest('hex');
    if (expected !== signature) {
      return res.status(400).json({ error: 'Payment signature verification failed' });
    }
  }

  const idempotencyKey = payment_id || order_id || `selfpay-${loan.id}-${Date.now()}`;
  const existing = get('SELECT * FROM transactions WHERE idempotency_key = ?', [idempotencyKey]);
  if (existing) {
    return res.json({
      transaction: {
        ...existing,
        customer_name: loan.customer_name,
        customer_code: loan.customer_code,
        customer_mobile: loan.customer_mobile,
        loan_ref: loan.loan_ref,
        total_outstanding: loan.total_outstanding,
      },
      loan,
      duplicate: true,
    });
  }

  const txnType = amt >= round2(loan.total_outstanding) - 0.05 ? 'full_settlement' : 'partial_repayment';
  const alloc = allocatePayment(loan, amt, txnType);
  const txnCode = generateTxnCode();
  const safeMethod = ['cash', 'upi', 'bank_transfer', 'other'].includes(payment_method)
    ? payment_method
    : 'upi';
  const refNo = payment_id || order_id || `ONLINE-${Date.now()}`;
  const desc = upi_vpa
    ? `Self-repayment via ${safeMethod.toUpperCase()} (${upi_vpa})`
    : `Online self-repayment via ${safeMethod.toUpperCase()}`;

  const { createdTxn, updatedLoan } = transaction(() => {
    const tRes = run(
      `INSERT INTO transactions (
        txn_code, customer_id, loan_id, txn_date, amount,
        principal_component, interest_component, fee_component,
        txn_type, payment_method, status, reference_no, idempotency_key,
        recorded_by, description
      ) VALUES (?, ?, ?, datetime('now'), ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?)`,
      [
        txnCode,
        req.user.customer_id,
        loan.id,
        amt,
        alloc.principal,
        alloc.interest,
        alloc.fee,
        txnType,
        safeMethod,
        refNo,
        idempotencyKey,
        req.user.id,
        desc,
      ]
    );
    const updated = recalcLoanBalancesFromLedger(loan.id);
    const created = get('SELECT * FROM transactions WHERE id = ?', [Number(tRes.lastInsertRowid)]);
    return { createdTxn: created, updatedLoan: updated };
  });

  logAudit({
    req,
    action: 'SELF_PAYMENT_COMPLETED',
    entityType: 'transaction',
    entityId: createdTxn.id,
    details: {
      txn_code: txnCode,
      loan_ref: loan.loan_ref,
      amount: amt,
      method: safeMethod,
      ref: refNo,
    },
  });

  sendNotification({
    userId: req.user.id,
    customerId: req.user.customer_id,
    loanId: loan.id,
    title: updatedLoan.status === 'completed' ? 'Loan Fully Settled!' : 'Payment Successful',
    message:
      updatedLoan.status === 'completed'
        ? `Your payment of ₹${amt.toLocaleString('en-IN')} (${txnCode}) settled loan ${loan.loan_ref}. Congratulations!`
        : `Your payment of ₹${amt.toLocaleString('en-IN')} (${txnCode}) for ${loan.loan_ref} is confirmed. Remaining: ₹${updatedLoan.total_outstanding.toLocaleString('en-IN')}.`,
    type: updatedLoan.status === 'completed' ? 'loan_completed' : 'payment_received',
    channels: ['in_app'],
  });

  const admins = all(`SELECT id FROM users WHERE role = 'admin' AND status = 'active'`);
  for (const a of admins) {
    sendNotification({
      userId: a.id,
      customerId: req.user.customer_id,
      loanId: loan.id,
      title: 'Online Repayment Received',
      message: `${loan.customer_name} paid ₹${amt.toLocaleString('en-IN')} online for ${loan.loan_ref} (${txnCode}).`,
      type: 'payment_received',
      channels: ['in_app'],
    });
  }

  res.status(201).json({
    transaction: {
      ...createdTxn,
      customer_name: loan.customer_name,
      customer_code: loan.customer_code,
      customer_mobile: loan.customer_mobile,
      loan_ref: loan.loan_ref,
      total_outstanding: updatedLoan.total_outstanding,
    },
    loan: updatedLoan,
  });
});

export default router;

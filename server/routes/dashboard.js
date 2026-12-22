import express from 'express';
import { all, get } from '../db/index.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { round2 } from '../utils/interest.js';

const router = express.Router();

router.get('/enterprise', requireAuth, requireRoles('admin', 'staff'), (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);

  const loanStats = get(`
    SELECT
      COALESCE(SUM(CASE WHEN status NOT IN ('pending','rejected','cancelled') THEN principal_amount ELSE 0 END), 0) AS total_lent,
      COALESCE(SUM(CASE WHEN status IN ('active','partially_paid','overdue') THEN outstanding_principal ELSE 0 END), 0) AS outstanding_principal,
      COALESCE(SUM(CASE WHEN status IN ('active','partially_paid','overdue') THEN outstanding_interest ELSE 0 END), 0) AS outstanding_interest,
      COALESCE(SUM(CASE WHEN status IN ('active','partially_paid','overdue') THEN total_outstanding ELSE 0 END), 0) AS total_outstanding,
      COALESCE(SUM(paid_interest), 0) AS total_interest_collected,
      COALESCE(SUM(total_paid), 0) AS total_repayments_received,
      COUNT(CASE WHEN status IN ('active','partially_paid','overdue') THEN 1 END) AS active_loans,
      COUNT(CASE WHEN status = 'completed' THEN 1 END) AS completed_loans,
      COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending_loans,
      COUNT(CASE WHEN status = 'overdue' THEN 1 END) AS overdue_loans
    FROM loans
  `);

  const custStats = get(`
    SELECT COUNT(*) AS active_customers FROM customers WHERE status = 'active'
  `);

  const overdueDue = get(`
    SELECT COUNT(*) AS overdue_count, COALESCE(SUM(total_due - paid_amount), 0) AS overdue_amount
    FROM repayment_schedules
    WHERE status = 'overdue'
  `);

  const todayColl = get(
    `SELECT COALESCE(SUM(amount), 0) AS amount, COUNT(*) AS count
     FROM transactions
     WHERE substr(txn_date, 1, 10) = ? AND status = 'completed' AND is_reversed = 0
       AND txn_type IN ('principal_repayment','interest_payment','partial_repayment','full_settlement')`,
    [today]
  );

  const monthlyColl = get(
    `SELECT COALESCE(SUM(amount), 0) AS amount, COALESCE(SUM(interest_component), 0) AS interest
     FROM transactions
     WHERE substr(txn_date, 1, 7) = ? AND status = 'completed' AND is_reversed = 0
       AND txn_type IN ('principal_repayment','interest_payment','partial_repayment','full_settlement')`,
    [monthPrefix]
  );

  const pendingReq = get(`SELECT COUNT(*) AS count FROM payment_requests WHERE status = 'pending'`);

  const recentTransactions = all(`
    SELECT t.*, c.full_name AS customer_name, c.customer_code, l.loan_ref
    FROM transactions t
    JOIN customers c ON c.id = t.customer_id
    JOIN loans l ON l.id = t.loan_id
    ORDER BY t.txn_date DESC, t.id DESC
    LIMIT 8
  `);

  // Build last 6 months chart series
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleString('en-US', { month: 'short' });
    const lentRow = get(
      `SELECT COALESCE(SUM(amount), 0) AS total FROM transactions
       WHERE substr(txn_date,1,7) = ? AND txn_type = 'disbursement' AND status = 'completed' AND is_reversed = 0`,
      [key]
    );
    const collRow = get(
      `SELECT COALESCE(SUM(amount), 0) AS total, COALESCE(SUM(interest_component), 0) AS interest
       FROM transactions
       WHERE substr(txn_date,1,7) = ? AND status = 'completed' AND is_reversed = 0
         AND txn_type IN ('principal_repayment','interest_payment','partial_repayment','full_settlement')`,
      [key]
    );
    months.push({
      month: label,
      key,
      lending: round2(lentRow?.total || 0),
      collections: round2(collRow?.total || 0),
      interest: round2(collRow?.interest || 0),
    });
  }

  // Loan distribution by status
  const distribution = all(`
    SELECT status, COUNT(*) AS count, COALESCE(SUM(principal_amount), 0) AS amount
    FROM loans
    GROUP BY status
  `);

  // Repayment performance by customer (top 6 borrowers)
  const performance = all(`
    SELECT c.full_name AS name,
           COALESCE(SUM(l.total_paid), 0) AS paid,
           COALESCE(SUM(l.total_outstanding), 0) AS outstanding
    FROM customers c
    JOIN loans l ON l.customer_id = c.id
    WHERE l.status NOT IN ('pending','rejected','cancelled')
    GROUP BY c.id
    ORDER BY paid DESC
    LIMIT 6
  `).map((r) => ({
    name: r.name.split(' ')[0],
    full_name: r.name,
    paid: round2(r.paid),
    outstanding: round2(r.outstanding),
    score: r.paid + r.outstanding > 0 ? Math.round((r.paid / (r.paid + r.outstanding)) * 100) : 0,
  }));

  res.json({
    kpis: {
      total_lent: round2(loanStats.total_lent),
      outstanding_principal: round2(loanStats.outstanding_principal),
      outstanding_interest: round2(loanStats.outstanding_interest),
      total_outstanding: round2(loanStats.total_outstanding),
      total_interest_collected: round2(loanStats.total_interest_collected),
      total_repayments_received: round2(loanStats.total_repayments_received),
      active_loans: loanStats.active_loans,
      completed_loans: loanStats.completed_loans,
      pending_loans: loanStats.pending_loans,
      overdue_loans: loanStats.overdue_loans,
      active_customers: custStats.active_customers,
      overdue_installments: overdueDue.overdue_count,
      overdue_amount: round2(overdueDue.overdue_amount),
      today_collections: round2(todayColl.amount),
      today_collection_count: todayColl.count,
      monthly_collections: round2(monthlyColl.amount),
      monthly_interest: round2(monthlyColl.interest),
      pending_payment_requests: pendingReq.count,
    },
    charts: {
      monthly: months,
      distribution,
      performance,
    },
    recent_transactions: recentTransactions,
  });
});

router.get('/customer', requireAuth, requireRoles('customer'), (req, res) => {
  const customerId = req.user.customer_id;
  if (!customerId) {
    return res.status(404).json({ error: 'Customer profile not linked' });
  }

  const summary = get(
    `SELECT
      COALESCE(SUM(CASE WHEN status NOT IN ('pending','rejected','cancelled') THEN principal_amount ELSE 0 END), 0) AS total_borrowed,
      COALESCE(SUM(total_paid), 0) AS total_repaid,
      COALESCE(SUM(CASE WHEN status IN ('active','partially_paid','overdue') THEN total_outstanding ELSE 0 END), 0) AS remaining_outstanding,
      COALESCE(SUM(CASE WHEN status IN ('active','partially_paid','overdue') THEN outstanding_interest ELSE 0 END), 0) AS pending_interest,
      COUNT(CASE WHEN status IN ('active','partially_paid','overdue') THEN 1 END) AS active_loans,
      COUNT(CASE WHEN status = 'completed' THEN 1 END) AS completed_loans
     FROM loans WHERE customer_id = ?`,
    [customerId]
  );

  const nextDue = get(
    `SELECT s.*, l.loan_ref
     FROM repayment_schedules s
     JOIN loans l ON l.id = s.loan_id
     WHERE l.customer_id = ? AND l.status IN ('active','partially_paid','overdue')
       AND s.status IN ('pending','partial','overdue')
     ORDER BY s.due_date ASC
     LIMIT 1`,
    [customerId]
  );

  const loans = all(
    `SELECT * FROM loans WHERE customer_id = ? ORDER BY created_at DESC`,
    [customerId]
  );

  const recentTransactions = all(
    `SELECT t.*, l.loan_ref
     FROM transactions t
     JOIN loans l ON l.id = t.loan_id
     WHERE t.customer_id = ?
     ORDER BY t.txn_date DESC, t.id DESC
     LIMIT 5`,
    [customerId]
  );

  const upcomingSchedule = all(
    `SELECT s.*, l.loan_ref
     FROM repayment_schedules s
     JOIN loans l ON l.id = s.loan_id
     WHERE l.customer_id = ? AND l.status IN ('active','partially_paid','overdue')
       AND s.status IN ('pending','partial','overdue')
     ORDER BY s.due_date ASC
     LIMIT 8`,
    [customerId]
  );

  res.json({
    summary: {
      total_borrowed: round2(summary.total_borrowed),
      total_repaid: round2(summary.total_repaid),
      remaining_outstanding: round2(summary.remaining_outstanding),
      pending_interest: round2(summary.pending_interest),
      active_loans: summary.active_loans,
      completed_loans: summary.completed_loans,
    },
    next_due: nextDue,
    loans,
    recent_transactions: recentTransactions,
    upcoming_schedule: upcomingSchedule,
  });
});

export default router;

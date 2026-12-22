import express from 'express';
import { all } from '../db/index.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { round2 } from '../utils/interest.js';

const router = express.Router();

router.get('/:type', requireAuth, requireRoles('admin', 'staff'), (req, res) => {
  const { type } = req.params;
  const { from = '', to = '', customer_id = '' } = req.query;

  const dateFilter = (col) => {
    const cond = [];
    const params = [];
    if (from) {
      cond.push(`substr(${col}, 1, 10) >= ?`);
      params.push(from);
    }
    if (to) {
      cond.push(`substr(${col}, 1, 10) <= ?`);
      params.push(to);
    }
    return { cond, params };
  };

  let title = 'Report';
  let columns = [];
  let rows = [];
  let summary = {};

  if (
    ['daily-collection', 'weekly-collection', 'monthly-collection', 'yearly-financial'].includes(
      type
    )
  ) {
    const titles = {
      'daily-collection': 'Daily Collection Report',
      'weekly-collection': 'Weekly Collection Report',
      'monthly-collection': 'Monthly Collection Report',
      'yearly-financial': 'Yearly Financial Report',
    };
    title = titles[type];
    const df = dateFilter('t.txn_date');
    df.cond.push(`t.status = 'completed' AND t.is_reversed = 0`);
    df.cond.push(
      `t.txn_type IN ('principal_repayment','interest_payment','partial_repayment','full_settlement')`
    );
    const where = `WHERE ${df.cond.join(' AND ')}`;
    rows = all(
      `SELECT t.txn_code, substr(t.txn_date, 1, 10) AS date, c.full_name AS customer, l.loan_ref,
              t.payment_method, t.principal_component AS principal, t.interest_component AS interest,
              t.fee_component AS fees, t.amount AS total
       FROM transactions t
       JOIN customers c ON c.id = t.customer_id
       JOIN loans l ON l.id = t.loan_id
       ${where}
       ORDER BY t.txn_date DESC`,
      df.params
    );
    columns = ['txn_code', 'date', 'customer', 'loan_ref', 'payment_method', 'principal', 'interest', 'fees', 'total'];
    summary = {
      records: rows.length,
      total_collected: round2(rows.reduce((s, r) => s + Number(r.total || 0), 0)),
      total_principal: round2(rows.reduce((s, r) => s + Number(r.principal || 0), 0)),
      total_interest: round2(rows.reduce((s, r) => s + Number(r.interest || 0), 0)),
    };
  } else if (type === 'total-lending') {
    title = 'Total Lending Report';
    const df = dateFilter('l.disbursement_date');
    df.cond.push(`l.status NOT IN ('rejected','cancelled')`);
    rows = all(
      `SELECT l.loan_ref, l.disbursement_date AS date, c.full_name AS customer, l.interest_method,
              l.interest_rate, l.principal_amount AS principal, l.total_interest, l.processing_fee AS fees,
              l.total_payable, l.status
       FROM loans l
       JOIN customers c ON c.id = l.customer_id
       WHERE ${df.cond.join(' AND ')}
       ORDER BY l.disbursement_date DESC`,
      df.params
    );
    columns = ['loan_ref', 'date', 'customer', 'interest_method', 'interest_rate', 'principal', 'total_interest', 'fees', 'total_payable', 'status'];
    summary = {
      loans: rows.length,
      total_principal: round2(rows.reduce((s, r) => s + Number(r.principal || 0), 0)),
      total_interest: round2(rows.reduce((s, r) => s + Number(r.total_interest || 0), 0)),
    };
  } else if (type === 'outstanding-loans') {
    title = 'Outstanding Loan Report';
    rows = all(
      `SELECT l.loan_ref, c.full_name AS customer, c.mobile, l.principal_amount AS principal,
              l.total_paid, l.outstanding_principal, l.outstanding_interest, l.total_outstanding, l.status
       FROM loans l
       JOIN customers c ON c.id = l.customer_id
       WHERE l.status IN ('active','partially_paid','overdue')
       ORDER BY l.total_outstanding DESC`
    );
    columns = ['loan_ref', 'customer', 'mobile', 'principal', 'total_paid', 'outstanding_principal', 'outstanding_interest', 'total_outstanding', 'status'];
    summary = {
      active_loans: rows.length,
      outstanding_principal: round2(rows.reduce((s, r) => s + Number(r.outstanding_principal || 0), 0)),
      total_outstanding: round2(rows.reduce((s, r) => s + Number(r.total_outstanding || 0), 0)),
    };
  } else if (type === 'interest-income') {
    title = 'Interest Income Report';
    const df = dateFilter('t.txn_date');
    df.cond.push(`t.status = 'completed' AND t.is_reversed = 0 AND t.interest_component > 0`);
    rows = all(
      `SELECT t.txn_code, substr(t.txn_date, 1, 10) AS date, c.full_name AS customer,
              l.loan_ref, l.interest_method, l.interest_rate, t.interest_component AS interest_earned
       FROM transactions t
       JOIN customers c ON c.id = t.customer_id
       JOIN loans l ON l.id = t.loan_id
       WHERE ${df.cond.join(' AND ')}
       ORDER BY t.txn_date DESC`,
      df.params
    );
    columns = ['txn_code', 'date', 'customer', 'loan_ref', 'interest_method', 'interest_rate', 'interest_earned'];
    summary = {
      entries: rows.length,
      total_interest_earned: round2(rows.reduce((s, r) => s + Number(r.interest_earned || 0), 0)),
    };
  } else if (type === 'customer-ledger') {
    title = 'Customer-wise Ledger';
    const cond = [];
    const params = [];
    if (customer_id) {
      cond.push('t.customer_id = ?');
      params.push(Number(customer_id));
    }
    const df = dateFilter('t.txn_date');
    cond.push(...df.cond);
    params.push(...df.params);
    const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
    rows = all(
      `SELECT t.txn_code, substr(t.txn_date, 1, 10) AS date, c.customer_code, c.full_name AS customer,
              l.loan_ref, t.txn_type, t.payment_method, t.amount, t.status
       FROM transactions t
       JOIN customers c ON c.id = t.customer_id
       JOIN loans l ON l.id = t.loan_id
       ${where}
       ORDER BY c.full_name ASC, t.txn_date DESC`,
      params
    );
    columns = ['txn_code', 'date', 'customer_code', 'customer', 'loan_ref', 'txn_type', 'payment_method', 'amount', 'status'];
    summary = { entries: rows.length };
  } else if (type === 'transactions') {
    title = 'Transaction Report';
    const df = dateFilter('t.txn_date');
    const where = df.cond.length ? `WHERE ${df.cond.join(' AND ')}` : '';
    rows = all(
      `SELECT t.txn_code, substr(t.txn_date, 1, 16) AS date, c.full_name AS customer, l.loan_ref,
              t.txn_type, t.payment_method, t.principal_component AS principal,
              t.interest_component AS interest, t.amount, t.status
       FROM transactions t
       JOIN customers c ON c.id = t.customer_id
       JOIN loans l ON l.id = t.loan_id
       ${where}
       ORDER BY t.txn_date DESC`,
      df.params
    );
    columns = ['txn_code', 'date', 'customer', 'loan_ref', 'txn_type', 'payment_method', 'principal', 'interest', 'amount', 'status'];
    summary = {
      transactions: rows.length,
      total_volume: round2(rows.reduce((s, r) => s + Number(r.amount || 0), 0)),
    };
  } else if (type === 'overdue-loans') {
    title = 'Overdue Loan Report';
    rows = all(
      `SELECT l.loan_ref, c.full_name AS customer, c.mobile,
              s.installment_no, s.due_date, s.total_due, s.paid_amount,
              ROUND(s.total_due - s.paid_amount, 2) AS overdue_amount
       FROM repayment_schedules s
       JOIN loans l ON l.id = s.loan_id
       JOIN customers c ON c.id = l.customer_id
       WHERE s.status = 'overdue' AND l.status IN ('active','partially_paid','overdue')
       ORDER BY s.due_date ASC`
    );
    columns = ['loan_ref', 'customer', 'mobile', 'installment_no', 'due_date', 'total_due', 'paid_amount', 'overdue_amount'];
    summary = {
      overdue_installments: rows.length,
      total_overdue: round2(rows.reduce((s, r) => s + Number(r.overdue_amount || 0), 0)),
    };
  } else if (type === 'completed-loans') {
    title = 'Completed Loan Report';
    rows = all(
      `SELECT l.loan_ref, c.full_name AS customer, l.disbursement_date, substr(l.closed_at, 1, 10) AS closed_date,
              l.principal_amount AS principal, l.total_interest, l.total_paid
       FROM loans l
       JOIN customers c ON c.id = l.customer_id
       WHERE l.status = 'completed'
       ORDER BY l.closed_at DESC`
    );
    columns = ['loan_ref', 'customer', 'disbursement_date', 'closed_date', 'principal', 'total_interest', 'total_paid'];
    summary = {
      completed_loans: rows.length,
      total_recovered: round2(rows.reduce((s, r) => s + Number(r.total_paid || 0), 0)),
    };
  } else {
    return res.status(404).json({ error: 'Unknown report type' });
  }

  res.json({ title, type, columns, rows, summary });
});

export default router;

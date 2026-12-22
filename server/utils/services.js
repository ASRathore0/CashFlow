import { all, get, run, getSetting } from '../db/index.js';
import { round2 } from './interest.js';

export function logAudit({ req, user, action, entityType, entityId, details }) {
  const actor = user || req?.user || null;
  const ip =
    req?.headers?.['x-forwarded-for']?.split(',')[0]?.trim() ||
    req?.socket?.remoteAddress ||
    'local';
  run(
    `INSERT INTO audit_logs (user_id, user_name, user_role, action, entity_type, entity_id, details_json, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      actor?.id || null,
      actor?.name || 'System',
      actor?.role || 'system',
      action,
      entityType,
      entityId != null ? String(entityId) : null,
      details ? JSON.stringify(details) : null,
      ip,
    ]
  );
}

export function sendNotification({
  userId = null,
  customerId = null,
  loanId = null,
  title,
  message,
  type = 'info',
  channels = ['in_app'],
}) {
  const cfg = getSetting('notifications', {
    in_app_enabled: true,
    sms_enabled: false,
    whatsapp_enabled: false,
    email_enabled: false,
  });

  for (const ch of channels) {
    if (ch === 'sms' && !cfg.sms_enabled) continue;
    if (ch === 'whatsapp' && !cfg.whatsapp_enabled) continue;
    if (ch === 'email' && !cfg.email_enabled) continue;
    const sentStatus = ch === 'in_app' ? 'delivered' : 'queued_simulated';
    run(
      `INSERT INTO notifications (user_id, customer_id, loan_id, title, message, type, channel, sent_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, customerId, loanId, title, message, type, ch, sentStatus]
    );
  }
}

export function nextCode(table, column, prefix, pad = 4) {
  const row = get(`SELECT ${column} AS code FROM ${table} WHERE ${column} LIKE ? ORDER BY id DESC LIMIT 1`, [
    `${prefix}%`,
  ]);
  if (!row?.code) return `${prefix}${String(1).padStart(pad, '0')}`;
  const numPart = row.code.slice(prefix.length).replace(/\D/g, '');
  const next = (parseInt(numPart, 10) || 0) + 1;
  return `${prefix}${String(next).padStart(pad, '0')}`;
}

export function generateCustomerCode() {
  return nextCode('customers', 'customer_code', 'CUST-', 4);
}

export function generateLoanRef() {
  const yr = new Date().getFullYear();
  return nextCode('loans', 'loan_ref', `LN-${yr}-`, 4);
}

export function generateTxnCode() {
  const yr = new Date().getFullYear();
  return nextCode('transactions', 'txn_code', `TXN-${yr}-`, 5);
}

/**
 * Recomputes a loan's schedule paid statuses and overdue flags cleanly from its ledger.
 */
export function syncLoanSchedule(loanId) {
  const loan = get('SELECT * FROM loans WHERE id = ?', [loanId]);
  if (!loan) return null;

  const schedule = all(
    'SELECT * FROM repayment_schedules WHERE loan_id = ? ORDER BY installment_no ASC',
    [loanId]
  );
  const today = new Date().toISOString().slice(0, 10);

  let remPrin = round2(loan.paid_principal);
  let remInt = round2(loan.paid_interest);
  let hasOverdue = false;

  for (const inst of schedule) {
    const pPaid = round2(Math.min(inst.principal_due, Math.max(0, remPrin)));
    remPrin = round2(remPrin - pPaid);
    const iPaid = round2(Math.min(inst.interest_due, Math.max(0, remInt)));
    remInt = round2(remInt - iPaid);
    const totalPaid = round2(pPaid + iPaid);

    let status = 'pending';
    if (totalPaid >= round2(inst.total_due) - 0.01) {
      status = 'paid';
    } else if (totalPaid > 0.01) {
      status = inst.due_date < today ? 'overdue' : 'partial';
    } else if (inst.due_date < today && ['active', 'partially_paid', 'overdue'].includes(loan.status)) {
      status = 'overdue';
    }

    if (status === 'overdue') hasOverdue = true;

    run(
      `UPDATE repayment_schedules
       SET paid_amount = ?, principal_paid = ?, interest_paid = ?, status = ?,
           paid_at = CASE WHEN ? = 'paid' AND paid_at IS NULL THEN datetime('now') ELSE paid_at END
       WHERE id = ?`,
      [totalPaid, pPaid, iPaid, status, status, inst.id]
    );
  }

  // Re-evaluate loan status if it is in a live state
  if (['active', 'partially_paid', 'overdue', 'completed'].includes(loan.status)) {
    let newStatus = loan.status;
    if (loan.total_outstanding <= 0.01) {
      newStatus = 'completed';
    } else if (hasOverdue) {
      newStatus = 'overdue';
    } else if (loan.total_paid > 0.01) {
      newStatus = 'partially_paid';
    } else {
      newStatus = 'active';
    }
    if (newStatus !== loan.status) {
      run(
        `UPDATE loans SET status = ?, closed_at = CASE WHEN ? = 'completed' THEN COALESCE(closed_at, datetime('now')) ELSE NULL END, updated_at = datetime('now') WHERE id = ?`,
        [newStatus, newStatus, loanId]
      );
    }
  }

  return get('SELECT * FROM loans WHERE id = ?', [loanId]);
}

export function recalcLoanBalancesFromLedger(loanId) {
  const loan = get('SELECT * FROM loans WHERE id = ?', [loanId]);
  if (!loan) return null;

  const txns = all(
    `SELECT * FROM transactions
     WHERE loan_id = ? AND status = 'completed' AND is_reversed = 0
     ORDER BY id ASC`,
    [loanId]
  );

  let paidPrincipal = 0;
  let paidInterest = 0;
  let paidFees = 0;
  let additionalCharges = 0;

  for (const t of txns) {
    if (t.txn_type === 'additional_charge') {
      additionalCharges = round2(additionalCharges + t.amount);
    } else if (
      ['principal_repayment', 'interest_payment', 'partial_repayment', 'full_settlement'].includes(
        t.txn_type
      )
    ) {
      paidPrincipal = round2(paidPrincipal + t.principal_component);
      paidInterest = round2(paidInterest + t.interest_component);
      paidFees = round2(paidFees + t.fee_component);
    }
  }

  const totalFees = round2((loan.processing_fee || 0) + additionalCharges);
  const outstandingPrincipal = round2(Math.max(0, loan.principal_amount - paidPrincipal));
  const outstandingInterest = round2(Math.max(0, loan.total_interest - paidInterest));
  const outstandingFees = round2(Math.max(0, totalFees - paidFees));
  const totalPaid = round2(paidPrincipal + paidInterest + paidFees);
  const totalOutstanding = round2(outstandingPrincipal + outstandingInterest + outstandingFees);
  const totalPayable = round2(loan.principal_amount + loan.total_interest + totalFees);

  run(
    `UPDATE loans
     SET paid_principal = ?, paid_interest = ?, paid_fees = ?, total_paid = ?,
         additional_charges = ?, total_payable = ?,
         outstanding_principal = ?, outstanding_interest = ?, outstanding_fees = ?, total_outstanding = ?,
         updated_at = datetime('now')
     WHERE id = ?`,
    [
      paidPrincipal,
      paidInterest,
      paidFees,
      totalPaid,
      additionalCharges,
      totalPayable,
      outstandingPrincipal,
      outstandingInterest,
      outstandingFees,
      totalOutstanding,
      loanId,
    ]
  );

  return syncLoanSchedule(loanId);
}

export function refreshAllOverdueStatuses() {
  const activeLoans = all(
    `SELECT id FROM loans WHERE status IN ('active', 'partially_paid', 'overdue')`
  );
  for (const l of activeLoans) {
    syncLoanSchedule(l.id);
  }
}

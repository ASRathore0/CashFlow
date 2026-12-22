import React, { useMemo, useState } from 'react';
import { Modal } from './UI.jsx';
import { api } from '../utils/api.js';
import { formatCurrency, PAYMENT_METHODS } from '../utils/format.js';

export default function RecordRepaymentModal({ open, onClose, loan, onSuccess }) {
  const [amount, setAmount] = useState(
    loan ? String(Math.min(loan.installment_amount || loan.total_outstanding, loan.total_outstanding)) : ''
  );
  const [txnType, setTxnType] = useState('partial_repayment');
  const [method, setMethod] = useState('upi');
  const [txnDate, setTxnDate] = useState(new Date().toISOString().slice(0, 10));
  const [refNo, setRefNo] = useState('');
  const [desc, setDesc] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (loan && open) {
      setAmount(
        String(
          Math.min(
            Number(loan.installment_amount) || Number(loan.total_outstanding),
            Number(loan.total_outstanding)
          )
        )
      );
      setTxnType('partial_repayment');
      setError('');
    }
  }, [loan, open]);

  const preview = useMemo(() => {
    if (!loan) return { fee: 0, interest: 0, principal: 0 };
    const amt = Number(amount) || 0;
    if (txnType === 'additional_charge') return { fee: amt, interest: 0, principal: 0 };
    if (txnType === 'principal_repayment') return { fee: 0, interest: 0, principal: amt };
    if (txnType === 'interest_payment') return { fee: 0, interest: amt, principal: 0 };
    const fee = Math.min(amt, Number(loan.outstanding_fees) || 0);
    let rem = amt - fee;
    const interest = Math.min(rem, Number(loan.outstanding_interest) || 0);
    rem -= interest;
    const principal = Math.min(rem, Number(loan.outstanding_principal) || 0);
    return {
      fee: Math.round(fee * 100) / 100,
      interest: Math.round(interest * 100) / 100,
      principal: Math.round(principal * 100) / 100,
    };
  }, [loan, amount, txnType]);

  if (!loan) return null;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const idempotencyKey = `repay-${loan.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const res = await api('/api/transactions', {
        method: 'POST',
        body: {
          loan_id: loan.id,
          amount: Number(amount),
          txn_type: txnType,
          payment_method: method,
          txn_date: txnDate,
          reference_no: refNo,
          description: desc,
          idempotency_key: idempotencyKey,
        },
      });
      onSuccess?.(res);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={`Record Transaction — ${loan.loan_ref}`}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-center">
          <div>
            <p className="text-[10px] uppercase text-slate-500 font-semibold">Out. Principal</p>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {formatCurrency(loan.outstanding_principal)}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase text-slate-500 font-semibold">Out. Interest</p>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {formatCurrency(loan.outstanding_interest)}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase text-slate-500 font-semibold">Total Due</p>
            <p className="text-sm font-bold text-brand-600 dark:text-brand-400">
              {formatCurrency(loan.total_outstanding)}
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Transaction Type</label>
            <select
              className="input"
              value={txnType}
              onChange={(e) => {
                const v = e.target.value;
                setTxnType(v);
                if (v === 'full_settlement') setAmount(String(loan.total_outstanding));
              }}
            >
              <option value="partial_repayment">Partial Repayment</option>
              <option value="full_settlement">Full Settlement</option>
              <option value="principal_repayment">Principal Repayment</option>
              <option value="interest_payment">Interest Payment</option>
              <option value="additional_charge">Additional Charge / Fee</option>
            </select>
          </div>
          <div>
            <label className="label">Amount (₹)</label>
            <input
              type="number"
              step="0.01"
              min="1"
              className="input font-semibold"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="label">Payment Method</label>
            <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Payment Date</label>
            <input
              type="date"
              className="input"
              value={txnDate}
              onChange={(e) => setTxnDate(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="p-3 rounded-xl bg-brand-50/70 dark:bg-brand-950/30 border border-brand-200/70 dark:border-brand-800">
          <p className="text-[11px] font-bold uppercase text-brand-700 dark:text-brand-300 mb-1.5">
            Transparent Allocation Preview
          </p>
          <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-200">
            <span>Fees: <strong>{formatCurrency(preview.fee)}</strong></span>
            <span>Interest: <strong>{formatCurrency(preview.interest)}</strong></span>
            <span>Principal: <strong>{formatCurrency(preview.principal)}</strong></span>
          </div>
        </div>

        <div>
          <label className="label">Reference No. (UPI / UTR / Cheque)</label>
          <input
            type="text"
            className="input"
            placeholder="Optional reference number"
            value={refNo}
            onChange={(e) => setRefNo(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Remarks</label>
          <input
            type="text"
            className="input"
            placeholder="Optional description or remarks"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn-primary">
            {busy ? 'Recording...' : 'Confirm & Record'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

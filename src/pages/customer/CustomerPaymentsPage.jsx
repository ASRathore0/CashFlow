import React, { useEffect, useState } from 'react';
import { Send, IndianRupee, ShieldCheck, FileCheck2 } from 'lucide-react';
import { api } from '../../utils/api.js';
import { formatCurrency, formatDate, PAYMENT_METHODS, titleCase } from '../../utils/format.js';
import { LoadingSpinner, PageHeader, StatusBadge } from '../../components/UI.jsx';
import PayNowModal from '../../components/PayNowModal.jsx';

export default function CustomerPaymentsPage() {
  const [dash, setDash] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('online');
  const [payLoan, setPayLoan] = useState(null);
  const [payAmt, setPayAmt] = useState(null);
  const [form, setForm] = useState({
    loan_id: '',
    amount: '',
    payment_method: 'upi',
    reference_no: '',
    payment_date: new Date().toISOString().slice(0, 10),
    notes: '',
  });
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [d, r] = await Promise.all([
        api('/api/dashboard/customer'),
        api('/api/collections/requests'),
      ]);
      setDash(d);
      setRequests(r);
      const active = d.loans.filter((l) => ['active', 'partially_paid', 'overdue'].includes(l.status));
      if (active.length && !form.loan_id) {
        setForm((f) => ({
          ...f,
          loan_id: String(active[0].id),
          amount: String(active[0].installment_amount || active[0].total_outstanding),
        }));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const submitManual = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/api/collections/requests', { method: 'POST', body: form });
      alert('Payment confirmation submitted! Our team will verify and update your balance shortly.');
      setForm((f) => ({ ...f, reference_no: '', notes: '' }));
      await load();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  const activeLoans = (dash?.loans || []).filter((l) =>
    ['active', 'partially_paid', 'overdue'].includes(l.status)
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments & Schedule"
        subtitle="Repay your loan instantly online or submit a payment confirmation reference."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pay Online / Manual Confirmation Card */}
        <div className="card p-5 space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-navy-950 border border-slate-200/70 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setMode('online')}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition ${
                mode === 'online'
                  ? 'bg-white dark:bg-navy-800 text-brand-700 dark:text-brand-300 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <IndianRupee className="w-3.5 h-3.5" /> Pay Online Now
            </button>
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition ${
                mode === 'manual'
                  ? 'bg-white dark:bg-navy-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5" /> Submit UTR
            </button>
          </div>

          {activeLoans.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">
              All clear! You have no active loans requiring payment.
            </p>
          ) : mode === 'online' ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-500">
                Choose a loan below to make an instant repayment via UPI, Card, or Net Banking. Your
                balance updates immediately with a downloadable PDF receipt.
              </p>
              {activeLoans.map((l) => (
                <div
                  key={l.id}
                  className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-navy-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-brand-600 dark:text-brand-400">
                        {l.loan_ref}
                      </span>
                      <StatusBadge status={l.status} />
                    </div>
                    <p className="text-lg font-extrabold text-slate-900 dark:text-white mt-1">
                      {formatCurrency(l.total_outstanding)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Next EMI: {formatCurrency(l.installment_amount)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPayAmt(l.installment_amount);
                        setPayLoan(l);
                      }}
                      className="btn-primary py-2 px-4 text-xs"
                    >
                      Pay Now
                    </button>
                  </div>
                </div>
              ))}
              <p className="text-[11px] text-slate-400 flex items-center gap-1 pt-1">
                <ShieldCheck className="w-3.5 h-3.5 text-brand-600" /> Instant ledger update &amp; PDF receipt
              </p>
            </div>
          ) : (
            <form onSubmit={submitManual} className="space-y-3.5">
              <p className="text-xs text-slate-500">
                Already paid outside the app? Submit the UTR / reference number for verification.
              </p>
              <div>
                <label className="label">Select Loan</label>
                <select
                  className="input"
                  value={form.loan_id}
                  onChange={(e) => setForm({ ...form, loan_id: e.target.value })}
                >
                  {activeLoans.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.loan_ref} — Due: {formatCurrency(l.total_outstanding)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Amount Paid (₹)</label>
                  <input
                    type="number"
                    required
                    min="1"
                    className="input font-semibold"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label">Method</label>
                  <select
                    className="input"
                    value={form.payment_method}
                    onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Payment Date</label>
                  <input
                    type="date"
                    className="input"
                    value={form.payment_date}
                    onChange={(e) => setForm({ ...form, payment_date: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label">UPI / UTR Reference</label>
                  <input
                    className="input"
                    placeholder="e.g. UPI4355..."
                    value={form.reference_no}
                    onChange={(e) => setForm({ ...form, reference_no: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="label">Notes (optional)</label>
                <input
                  className="input"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>
              <button disabled={busy} type="submit" className="btn-secondary w-full">
                <Send className="w-4 h-4" /> {busy ? 'Submitting...' : 'Submit Payment Confirmation'}
              </button>
            </form>
          )}
        </div>

        {/* Upcoming Installments */}
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Upcoming Installments
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(dash?.upcoming_schedule || []).length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-400">No upcoming dues.</p>
            ) : (
              dash.upcoming_schedule.map((s) => {
                const due = Math.round((s.total_due - s.paid_amount) * 100) / 100;
                const parentLoan = activeLoans.find((l) => l.id === s.loan_id);
                return (
                  <div key={s.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {s.loan_ref} — #{s.installment_no}
                      </p>
                      <p className="text-xs text-slate-500">Due: {formatDate(s.due_date)}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="text-sm font-bold">{formatCurrency(due)}</p>
                        <StatusBadge status={s.status} />
                      </div>
                      {parentLoan && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayAmt(due);
                            setPayLoan(parentLoan);
                          }}
                          className="btn-primary py-1.5 px-3 text-xs shrink-0"
                        >
                          Pay
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Submitted Manual Payment Requests */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Submitted Payment Requests
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Loan</th>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Method / Ref</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-left">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {requests.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-mono text-xs">{r.loan_ref}</td>
                  <td className="px-4 py-3 text-xs">{formatDate(r.payment_date)}</td>
                  <td className="px-4 py-3 text-xs">
                    {titleCase(r.payment_method)} {r.reference_no ? `• ${r.reference_no}` : ''}
                  </td>
                  <td className="px-4 py-3 text-right font-bold">{formatCurrency(r.amount)}</td>
                  <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                </tr>
              ))}
              {requests.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-slate-400">
                    No manual payment requests submitted yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <PayNowModal
        open={!!payLoan}
        onClose={() => setPayLoan(null)}
        loan={payLoan}
        initialAmount={payAmt}
        onSuccess={load}
      />
    </div>
  );
}

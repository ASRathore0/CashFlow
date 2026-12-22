import React, { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { api } from '../../utils/api.js';
import { formatCurrency, formatDate, PAYMENT_METHODS, titleCase } from '../../utils/format.js';
import { LoadingSpinner, PageHeader, StatusBadge } from '../../components/UI.jsx';

export default function CustomerPaymentsPage() {
  const [dash, setDash] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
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

  const submit = async (e) => {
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
        subtitle="View upcoming installments and submit repayment confirmations for verification."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Submit Payment Confirmation */}
        <div className="card p-5">
          <h3 className="text-base font-bold text-slate-900 dark:text-white mb-4">
            Submit Repayment Confirmation
          </h3>
          {activeLoans.length === 0 ? (
            <p className="text-sm text-slate-500">You have no active loans requiring payment.</p>
          ) : (
            <form onSubmit={submit} className="space-y-3.5">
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
              <button disabled={busy} type="submit" className="btn-primary w-full">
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
              dash.upcoming_schedule.map((s) => (
                <div key={s.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {s.loan_ref} — #{s.installment_no}
                    </p>
                    <p className="text-xs text-slate-500">Due: {formatDate(s.due_date)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold">{formatCurrency(s.total_due - s.paid_amount)}</p>
                    <StatusBadge status={s.status} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Submitted Payment Requests */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            My Payment Requests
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
                  <td className="px-4 py-3 text-xs">{titleCase(r.payment_method)} {r.reference_no ? `• ${r.reference_no}` : ''}</td>
                  <td className="px-4 py-3 text-right font-bold">{formatCurrency(r.amount)}</td>
                  <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                </tr>
              ))}
              {requests.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-slate-400">No requests submitted yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

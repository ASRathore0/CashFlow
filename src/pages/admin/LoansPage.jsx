import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Landmark, Eye, Calculator } from 'lucide-react';
import { api } from '../../utils/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatCurrency, formatDate, INTEREST_METHODS, PAYMENT_METHODS, titleCase } from '../../utils/format.js';
import {
  EmptyState,
  LoadingSpinner,
  Modal,
  PageHeader,
  StatusBadge,
} from '../../components/UI.jsx';

export default function LoansPage() {
  const { user } = useAuth();
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [method, setMethod] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      if (search) p.set('search', search);
      if (status) p.set('status', status);
      if (method) p.set('method', method);
      const data = await api(`/api/loans?${p.toString()}`);
      setLoans(data);
    } finally {
      setLoading(false);
    }
  }, [search, status, method]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Loan Management"
        subtitle="Create, approve, disburse, and monitor loans across all interest methods."
        actions={
          <button onClick={() => setCreateOpen(true)} className="btn-primary">
            <Plus className="w-4 h-4" /> New Loan
          </button>
        }
      />

      <div className="card p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            className="input pl-10"
            placeholder="Search loan ref, customer, mobile..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="active">Active</option>
          <option value="partially_paid">Partially Paid</option>
          <option value="overdue">Overdue</option>
          <option value="completed">Completed</option>
          <option value="rejected">Rejected</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="">All Interest Methods</option>
          {INTEREST_METHODS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : loans.length === 0 ? (
          <EmptyState
            icon={Landmark}
            title="No loans found"
            description="Create a new loan agreement to get started."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3 text-left">Loan Ref</th>
                  <th className="px-5 py-3 text-left">Customer</th>
                  <th className="px-5 py-3 text-right">Principal</th>
                  <th className="px-5 py-3 text-left">Interest Terms</th>
                  <th className="px-5 py-3 text-right">Total Payable</th>
                  <th className="px-5 py-3 text-right">Outstanding</th>
                  <th className="px-5 py-3 text-left">Disbursed</th>
                  <th className="px-5 py-3 text-left">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loans.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3.5 font-mono text-xs font-bold text-brand-600 dark:text-brand-400">
                      <Link to={`/loans/${l.id}`}>{l.loan_ref}</Link>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900 dark:text-white">{l.customer_name}</p>
                      <p className="text-xs text-slate-400">{l.customer_code}</p>
                    </td>
                    <td className="px-5 py-3.5 text-right font-medium">
                      {formatCurrency(l.principal_amount)}
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        {l.interest_rate}% • {l.duration_value} {l.duration_unit}
                      </p>
                      <p className="text-slate-400">{titleCase(l.interest_method)}</p>
                    </td>
                    <td className="px-5 py-3.5 text-right text-slate-600 dark:text-slate-300">
                      {formatCurrency(l.total_payable)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold text-slate-900 dark:text-white">
                      {formatCurrency(l.total_outstanding)}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {formatDate(l.disbursement_date)}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={l.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link to={`/loans/${l.id}`} className="btn-secondary py-1.5 px-3 text-xs">
                        <Eye className="w-3.5 h-3.5" /> View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <CreateLoanModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        isAdmin={user?.role === 'admin'}
        onCreated={() => {
          setCreateOpen(false);
          load();
        }}
      />
    </div>
  );
}

function CreateLoanModal({ open, onClose, onCreated, isAdmin }) {
  const [customers, setCustomers] = useState([]);
  const [form, setForm] = useState({
    customer_id: '',
    principal_amount: 50000,
    interest_rate: 16,
    interest_method: 'reducing_balance',
    duration_value: 12,
    duration_unit: 'months',
    repayment_frequency: 'monthly',
    disbursement_date: new Date().toISOString().slice(0, 10),
    processing_fee: 750,
    initial_status: isAdmin ? 'active' : 'pending',
    payment_method: 'bank_transfer',
    notes: '',
  });
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      api('/api/customers').then((rows) => {
        setCustomers(rows);
        if (rows.length && !form.customer_id) {
          setForm((f) => ({ ...f, customer_id: String(rows[0].id) }));
        }
      });
    }
  }, [open]);

  useEffect(() => {
    if (!open || !form.principal_amount) return;
    const t = setTimeout(() => {
      api('/api/loans/preview', { method: 'POST', body: form })
        .then(setPreview)
        .catch(() => setPreview(null));
    }, 180);
    return () => clearTimeout(t);
  }, [open, form.principal_amount, form.interest_rate, form.interest_method, form.duration_value, form.duration_unit, form.repayment_frequency, form.disbursement_date, form.processing_fee]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/loans', { method: 'POST', body: form });
      onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Issue New Loan" maxWidth="max-w-3xl">
      <form onSubmit={submit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 text-xs">
            {error}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="label">Select Customer *</label>
            <select
              className="input"
              required
              value={form.customer_id}
              onChange={(e) => set('customer_id', e.target.value)}
            >
              <option value="">Choose borrower...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name} ({c.customer_code} — {c.mobile})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">Principal Amount (₹) *</label>
            <input
              type="number"
              min="100"
              className="input font-semibold"
              required
              value={form.principal_amount}
              onChange={(e) => set('principal_amount', e.target.value)}
            />
          </div>
          <div>
            <label className="label">Interest Rate (%)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              className="input"
              required
              value={form.interest_rate}
              onChange={(e) => set('interest_rate', e.target.value)}
            />
          </div>
          <div>
            <label className="label">Calculation Method</label>
            <select
              className="input"
              value={form.interest_method}
              onChange={(e) => set('interest_method', e.target.value)}
            >
              {INTEREST_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">Duration</label>
            <div className="flex gap-2">
              <input
                type="number"
                min="1"
                className="input w-24"
                value={form.duration_value}
                onChange={(e) => set('duration_value', e.target.value)}
              />
              <select
                className="input flex-1"
                value={form.duration_unit}
                onChange={(e) => set('duration_unit', e.target.value)}
              >
                <option value="days">Days</option>
                <option value="weeks">Weeks</option>
                <option value="months">Months</option>
              </select>
            </div>
          </div>

          <div>
            <label className="label">Repayment Frequency</label>
            <select
              className="input"
              value={form.repayment_frequency}
              onChange={(e) => set('repayment_frequency', e.target.value)}
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="biweekly">Bi-weekly</option>
              <option value="monthly">Monthly</option>
              <option value="bullet">Bullet (End of Term)</option>
            </select>
          </div>

          <div>
            <label className="label">Disbursement Date</label>
            <input
              type="date"
              className="input"
              value={form.disbursement_date}
              onChange={(e) => set('disbursement_date', e.target.value)}
            />
          </div>

          <div>
            <label className="label">Processing Fee (₹)</label>
            <input
              type="number"
              min="0"
              className="input"
              value={form.processing_fee}
              onChange={(e) => set('processing_fee', e.target.value)}
            />
          </div>

          {isAdmin && (
            <>
              <div>
                <label className="label">Initial Status</label>
                <select
                  className="input"
                  value={form.initial_status}
                  onChange={(e) => set('initial_status', e.target.value)}
                >
                  <option value="active">Activate & Disburse Now</option>
                  <option value="approved">Approved (Disburse Later)</option>
                  <option value="pending">Pending Review</option>
                </select>
              </div>
              <div>
                <label className="label">Disbursement Method</label>
                <select
                  className="input"
                  value={form.payment_method}
                  onChange={(e) => set('payment_method', e.target.value)}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>

        {/* Live Calculation Summary */}
        {preview && (
          <div className="p-4 rounded-2xl bg-brand-50/70 dark:bg-brand-950/30 border border-brand-200 dark:border-brand-800">
            <div className="flex items-center gap-2 text-xs font-bold uppercase text-brand-700 dark:text-brand-300 mb-3">
              <Calculator className="w-4 h-4" /> Transparent Loan Breakdown Preview
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div>
                <p className="text-[11px] text-slate-500">Total Interest</p>
                <p className="font-bold text-slate-900 dark:text-white">
                  {formatCurrency(preview.total_interest)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Total Payable</p>
                <p className="font-bold text-brand-700 dark:text-brand-300">
                  {formatCurrency(preview.total_payable)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">
                  Installment ({preview.total_installments}x)
                </p>
                <p className="font-bold text-slate-900 dark:text-white">
                  {formatCurrency(preview.installment_amount)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Maturity Date</p>
                <p className="font-bold text-slate-900 dark:text-white">
                  {formatDate(preview.maturity_date)}
                </p>
              </div>
            </div>
          </div>
        )}

        <div>
          <label className="label">Notes & Agreement Remarks</label>
          <textarea
            className="input"
            rows={2}
            value={form.notes}
            onChange={(e) => set('notes', e.target.value)}
            placeholder="Purpose of loan, collateral notes, etc."
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn-primary">
            {busy ? 'Creating...' : 'Create Loan Agreement'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

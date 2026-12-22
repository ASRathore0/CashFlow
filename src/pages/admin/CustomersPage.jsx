import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Users, Eye, ShieldCheck } from 'lucide-react';
import { api } from '../../utils/api.js';
import { formatCurrency } from '../../utils/format.js';
import {
  EmptyState,
  LoadingSpinner,
  Modal,
  PageHeader,
  StatusBadge,
} from '../../components/UI.jsx';

export default function CustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (status) params.set('status', status);
      const data = await api(`/api/customers?${params.toString()}`);
      setCustomers(data);
    } finally {
      setLoading(false);
    }
  }, [search, status]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers"
        subtitle="Manage borrower profiles, KYC identity details, documents, and account status."
        actions={
          <button onClick={() => setModalOpen(true)} className="btn-primary">
            <Plus className="w-4 h-4" /> Add Customer
          </button>
        }
      />

      <div className="card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            className="input pl-10"
            placeholder="Search by name, customer ID, mobile, or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="input sm:w-44"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="blocked">Blocked</option>
        </select>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : customers.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No customers found"
            description="Add a new customer to start issuing loans."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3 text-left font-semibold">Customer</th>
                  <th className="px-5 py-3 text-left font-semibold">Contact</th>
                  <th className="px-5 py-3 text-left font-semibold">KYC ID</th>
                  <th className="px-5 py-3 text-right font-semibold">Total Borrowed</th>
                  <th className="px-5 py-3 text-right font-semibold">Outstanding</th>
                  <th className="px-5 py-3 text-left font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 font-bold text-xs flex items-center justify-center shrink-0">
                          {c.full_name.charAt(0)}
                        </div>
                        <div>
                          <Link
                            to={`/customers/${c.id}`}
                            className="font-semibold text-slate-900 dark:text-white hover:text-brand-600"
                          >
                            {c.full_name}
                          </Link>
                          <p className="text-xs font-mono text-slate-400">{c.customer_code}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="text-xs font-medium text-slate-900 dark:text-white">{c.mobile}</p>
                      <p className="text-xs text-slate-400">{c.email || '—'}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-1.5 text-xs">
                        {c.kyc_verified ? (
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                        ) : null}
                        <span className="text-slate-600 dark:text-slate-300">
                          {c.id_type ? `${c.id_type}: ${c.id_number_masked}` : 'Pending'}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right font-medium">
                      {formatCurrency(c.total_borrowed)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold text-brand-600 dark:text-brand-400">
                      {formatCurrency(c.total_outstanding)}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link to={`/customers/${c.id}`} className="btn-secondary py-1.5 px-3 text-xs">
                        <Eye className="w-3.5 h-3.5" /> Profile
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <AddCustomerModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={() => {
          setModalOpen(false);
          load();
        }}
      />
    </div>
  );
}

function AddCustomerModal({ open, onClose, onCreated }) {
  const [form, setForm] = useState({
    full_name: '',
    mobile: '',
    email: '',
    address: '',
    dob: '',
    id_type: 'Aadhaar',
    id_number: '',
    occupation: '',
    monthly_income: '',
    kyc_verified: true,
    notes: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const update = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/customers', { method: 'POST', body: form });
      onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Register New Customer" maxWidth="max-w-2xl">
      <form onSubmit={submit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs">
            {error}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Full Name *</label>
            <input
              className="input"
              required
              value={form.full_name}
              onChange={(e) => update('full_name', e.target.value)}
            />
          </div>
          <div>
            <label className="label">Mobile Number *</label>
            <input
              className="input"
              required
              value={form.mobile}
              onChange={(e) => update('mobile', e.target.value)}
            />
          </div>
          <div>
            <label className="label">Email (optional)</label>
            <input
              type="email"
              className="input"
              value={form.email}
              onChange={(e) => update('email', e.target.value)}
            />
          </div>
          <div>
            <label className="label">Date of Birth (optional)</label>
            <input
              type="date"
              className="input"
              value={form.dob}
              onChange={(e) => update('dob', e.target.value)}
            />
          </div>
          <div>
            <label className="label">ID Type</label>
            <select
              className="input"
              value={form.id_type}
              onChange={(e) => update('id_type', e.target.value)}
            >
              <option>Aadhaar</option>
              <option>PAN</option>
              <option>Voter ID</option>
              <option>Passport</option>
              <option>Driving License</option>
            </select>
          </div>
          <div>
            <label className="label">ID Number (encrypted)</label>
            <input
              className="input"
              placeholder="Will be encrypted & masked"
              value={form.id_number}
              onChange={(e) => update('id_number', e.target.value)}
            />
          </div>
          <div>
            <label className="label">Occupation</label>
            <input
              className="input"
              value={form.occupation}
              onChange={(e) => update('occupation', e.target.value)}
            />
          </div>
          <div>
            <label className="label">Monthly Income (₹)</label>
            <input
              type="number"
              className="input"
              value={form.monthly_income}
              onChange={(e) => update('monthly_income', e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="label">Address</label>
          <textarea
            className="input"
            rows={2}
            value={form.address}
            onChange={(e) => update('address', e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={form.kyc_verified}
            onChange={(e) => update('kyc_verified', e.target.checked)}
            className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          Mark KYC Identity as Verified
        </label>
        <p className="text-xs text-slate-400">
          A customer portal login will be auto-created using their mobile number (default password:
          <code className="mx-1">customer123</code> or Mobile OTP).
        </p>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn-primary">
            {busy ? 'Saving...' : 'Create Customer'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

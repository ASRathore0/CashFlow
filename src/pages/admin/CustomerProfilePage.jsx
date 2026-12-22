import React, { useEffect, useState, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Upload, FileText, ShieldCheck } from 'lucide-react';
import { api, getToken } from '../../utils/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatCurrency, formatDate, titleCase } from '../../utils/format.js';
import { exportCustomerStatementPDF } from '../../utils/exportDocs.js';
import { KpiCard, LoadingSpinner, PageHeader, StatusBadge } from '../../components/UI.jsx';

export default function CustomerProfilePage() {
  const { id } = useParams();
  const { enterprise } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('loans');
  const [docType, setDocType] = useState('Aadhaar Card');
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api(`/api/customers/${id}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('doc_type', docType);
      fd.append('file', file);
      await api(`/api/customers/${id}/documents`, { method: 'POST', body: fd });
      await load();
    } catch (err) {
      alert(err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  if (loading) return <LoadingSpinner />;
  if (!data) return <div className="p-8 text-center">Customer not found</div>;

  const { customer, loans, transactions, documents } = data;
  const totalBorrowed = loans
    .filter((l) => !['pending', 'rejected', 'cancelled'].includes(l.status))
    .reduce((s, l) => s + Number(l.principal_amount), 0);
  const totalPaid = loans.reduce((s, l) => s + Number(l.total_paid), 0);
  const totalOut = loans
    .filter((l) => ['active', 'partially_paid', 'overdue'].includes(l.status))
    .reduce((s, l) => s + Number(l.total_outstanding), 0);

  return (
    <div className="space-y-6">
      <Link
        to="/customers"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-600"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Customers
      </Link>

      <PageHeader
        title={customer.full_name}
        subtitle={`${customer.customer_code} • ${customer.mobile} ${customer.email ? `• ${customer.email}` : ''}`}
        actions={
          <button
            onClick={() => exportCustomerStatementPDF(customer, loans, transactions, enterprise)}
            className="btn-secondary"
          >
            <Download className="w-4 h-4" /> Download Statement PDF
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <KpiCard title="Total Borrowed" value={formatCurrency(totalBorrowed)} tone="brand" />
        <KpiCard title="Total Repaid" value={formatCurrency(totalPaid)} tone="sky" />
        <KpiCard title="Outstanding" value={formatCurrency(totalOut)} tone="indigo" />
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase text-slate-500">KYC & Status</p>
          <div className="mt-2 flex items-center gap-2">
            <StatusBadge status={customer.status} />
            {customer.kyc_verified ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                <ShieldCheck className="w-3.5 h-3.5" /> Verified
              </span>
            ) : null}
          </div>
          <p className="text-xs text-slate-500 mt-2">
            {customer.id_type ? `${customer.id_type}: ${customer.id_number_masked}` : 'No ID on file'}
          </p>
        </div>
      </div>

      {/* Info Card */}
      <div className="card p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
        <div>
          <p className="text-xs text-slate-400 font-semibold uppercase">Address</p>
          <p className="mt-1 text-slate-800 dark:text-slate-200">{customer.address || '—'}</p>
        </div>
        <div>
          <p className="text-xs text-slate-400 font-semibold uppercase">Occupation / Income</p>
          <p className="mt-1 text-slate-800 dark:text-slate-200">
            {customer.occupation || '—'}{' '}
            {customer.monthly_income ? `(${formatCurrency(customer.monthly_income)}/mo)` : ''}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400 font-semibold uppercase">Date of Birth</p>
          <p className="mt-1 text-slate-800 dark:text-slate-200">{formatDate(customer.dob)}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
        {[
          { k: 'loans', label: `Loans (${loans.length})` },
          { k: 'transactions', label: `Transactions (${transactions.length})` },
          { k: 'documents', label: `Documents (${documents.length})` },
        ].map((t) => (
          <button
            key={t.k}
            onClick={() => setTab(t.k)}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition ${
              tab === t.k
                ? 'border-brand-600 text-brand-600 dark:text-brand-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'loans' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 text-left">Loan Ref</th>
                <th className="px-5 py-3 text-right">Principal</th>
                <th className="px-5 py-3 text-right">Rate</th>
                <th className="px-5 py-3 text-right">Total Paid</th>
                <th className="px-5 py-3 text-right">Outstanding</th>
                <th className="px-5 py-3 text-left">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loans.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3 font-mono font-semibold text-brand-600">
                    <Link to={`/loans/${l.id}`}>{l.loan_ref}</Link>
                  </td>
                  <td className="px-5 py-3 text-right">{formatCurrency(l.principal_amount)}</td>
                  <td className="px-5 py-3 text-right text-xs">
                    {l.interest_rate}% ({titleCase(l.interest_method)})
                  </td>
                  <td className="px-5 py-3 text-right">{formatCurrency(l.total_paid)}</td>
                  <td className="px-5 py-3 text-right font-semibold">
                    {formatCurrency(l.total_outstanding)}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge status={l.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'transactions' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 text-left">Txn ID</th>
                <th className="px-5 py-3 text-left">Loan</th>
                <th className="px-5 py-3 text-left">Type</th>
                <th className="px-5 py-3 text-left">Method</th>
                <th className="px-5 py-3 text-left">Date</th>
                <th className="px-5 py-3 text-right">Amount</th>
                <th className="px-5 py-3 text-left">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {transactions.map((t) => (
                <tr key={t.id}>
                  <td className="px-5 py-3 font-mono text-xs font-semibold">{t.txn_code}</td>
                  <td className="px-5 py-3 text-xs font-mono text-brand-600">{t.loan_ref}</td>
                  <td className="px-5 py-3 text-xs">{titleCase(t.txn_type)}</td>
                  <td className="px-5 py-3 text-xs">{titleCase(t.payment_method)}</td>
                  <td className="px-5 py-3 text-xs text-slate-500">{formatDate(t.txn_date)}</td>
                  <td className="px-5 py-3 text-right font-semibold">{formatCurrency(t.amount)}</td>
                  <td className="px-5 py-3">
                    <StatusBadge status={t.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'documents' && (
        <div className="card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <select
              className="input sm:w-52"
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
            >
              <option>Aadhaar Card</option>
              <option>PAN Card</option>
              <option>Address Proof</option>
              <option>Income Proof</option>
              <option>Profile Photo</option>
              <option>Other Document</option>
            </select>
            <label className="btn-primary cursor-pointer">
              <Upload className="w-4 h-4" />
              {uploading ? 'Uploading...' : 'Upload Document (PDF/Image)'}
              <input
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={handleUpload}
                disabled={uploading}
              />
            </label>
          </div>
          {documents.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No documents uploaded yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {documents.map((d) => (
                <div
                  key={d.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText className="w-5 h-5 text-brand-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {d.doc_type}
                      </p>
                      <p className="text-xs text-slate-400 truncate">{d.original_name}</p>
                    </div>
                  </div>
                  <a
                    href={`/api/customers/${id}/documents/${d.id}/file?token=${encodeURIComponent(getToken())}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary py-1.5 px-2.5 text-xs"
                  >
                    View
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

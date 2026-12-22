import React, { useEffect, useState, useCallback } from 'react';
import { Search, Download, RotateCcw, ReceiptText, Lock } from 'lucide-react';
import { api } from '../../utils/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatCurrency, formatDate, PAYMENT_METHODS, titleCase } from '../../utils/format.js';
import { exportReceiptPDF } from '../../utils/exportDocs.js';
import {
  EmptyState,
  LoadingSpinner,
  PageHeader,
  StatusBadge,
} from '../../components/UI.jsx';

export default function TransactionsPage() {
  const { user, enterprise } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [txnType, setTxnType] = useState('');
  const [method, setMethod] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      if (search) p.set('search', search);
      if (txnType) p.set('txn_type', txnType);
      if (method) p.set('payment_method', method);
      if (from) p.set('from', from);
      if (to) p.set('to', to);
      const data = await api(`/api/transactions?${p.toString()}`);
      setRows(data);
    } finally {
      setLoading(false);
    }
  }, [search, txnType, method, from, to]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const handleReverse = async (txn) => {
    const reason = prompt(`Enter reason for reversing ${txn.txn_code}:`);
    if (!reason) return;
    try {
      await api(`/api/transactions/${txn.id}/reverse`, {
        method: 'POST',
        body: { reason },
      });
      await load();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Ledger & Transactions"
        subtitle="Immutable centralized ledger. Transactions cannot be deleted — corrections use reversal entries."
        actions={
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <Lock className="w-3.5 h-3.5 text-brand-600" /> Audit-Protected Ledger
          </span>
        }
      />

      <div className="card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            className="input pl-10"
            placeholder="Search txn ID, loan ref, customer, ref no..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="input" value={txnType} onChange={(e) => setTxnType(e.target.value)}>
          <option value="">All Types</option>
          <option value="disbursement">Disbursement</option>
          <option value="partial_repayment">Partial Repayment</option>
          <option value="principal_repayment">Principal Repayment</option>
          <option value="interest_payment">Interest Payment</option>
          <option value="full_settlement">Full Settlement</option>
          <option value="additional_charge">Additional Charge</option>
          <option value="refund_reversal">Refund / Reversal</option>
        </select>
        <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="">All Methods</option>
          {PAYMENT_METHODS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
        <div className="flex gap-2">
          <input type="date" className="input text-xs" value={from} onChange={(e) => setFrom(e.target.value)} />
          <input type="date" className="input text-xs" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : rows.length === 0 ? (
          <EmptyState icon={ReceiptText} title="No transactions found" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Txn ID</th>
                  <th className="px-4 py-3 text-left">Customer</th>
                  <th className="px-4 py-3 text-left">Loan Ref</th>
                  <th className="px-4 py-3 text-left">Type / Method</th>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-right">Prin / Int</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{t.txn_code}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-white">{t.customer_name}</p>
                      <p className="text-[11px] text-slate-400">{t.recorded_by_name || 'System'}</p>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-brand-600 dark:text-brand-400">
                      {t.loan_ref}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium">{titleCase(t.txn_type)}</p>
                      <p className="text-slate-400">{titleCase(t.payment_method)}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{formatDate(t.txn_date)}</td>
                    <td className="px-4 py-3 text-right text-[11px] text-slate-500">
                      P: {formatCurrency(t.principal_component)}
                      <br />I: {formatCurrency(t.interest_component)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold">{formatCurrency(t.amount)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => exportReceiptPDF(t, enterprise)}
                        className="btn-secondary py-1 px-2 text-xs mr-1.5"
                        title="Download Receipt"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {user?.role === 'admin' &&
                        !t.is_reversed &&
                        t.status === 'completed' &&
                        !['disbursement', 'refund_reversal'].includes(t.txn_type) && (
                          <button
                            onClick={() => handleReverse(t)}
                            className="btn-secondary py-1 px-2 text-xs text-rose-600 hover:bg-rose-50"
                            title="Create Reversal Entry"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

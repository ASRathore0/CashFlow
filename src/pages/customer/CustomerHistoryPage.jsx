import React, { useEffect, useState } from 'react';
import { Download, History } from 'lucide-react';
import { api } from '../../utils/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatCurrency, formatDate, titleCase } from '../../utils/format.js';
import { exportReceiptPDF } from '../../utils/exportDocs.js';
import { EmptyState, LoadingSpinner, PageHeader, StatusBadge } from '../../components/UI.jsx';

export default function CustomerHistoryPage() {
  const { enterprise } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api('/api/transactions')
      .then(setRows)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <PageHeader title="Transaction History" subtitle="Download official PDF receipts for every repayment and disbursement." />

      <div className="card overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={History} title="No transactions yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Txn ID</th>
                  <th className="px-4 py-3 text-left">Loan</th>
                  <th className="px-4 py-3 text-left">Type / Method</th>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{t.txn_code}</td>
                    <td className="px-4 py-3 font-mono text-xs text-brand-600">{t.loan_ref}</td>
                    <td className="px-4 py-3 text-xs">
                      <p>{titleCase(t.txn_type)}</p>
                      <p className="text-slate-400">{titleCase(t.payment_method)}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{formatDate(t.txn_date)}</td>
                    <td className="px-4 py-3 text-right font-bold">{formatCurrency(t.amount)}</td>
                    <td className="px-4 py-3"><StatusBadge status={t.status} /></td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => exportReceiptPDF(t, enterprise)}
                        className="btn-secondary py-1 px-2.5 text-xs"
                      >
                        <Download className="w-3.5 h-3.5" /> PDF
                      </button>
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

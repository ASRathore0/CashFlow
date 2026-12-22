import React, { useEffect, useState } from 'react';
import { FileDown, FileSpreadsheet, FileText } from 'lucide-react';
import { api } from '../../utils/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { titleCase } from '../../utils/format.js';
import {
  exportReportPDF,
  exportReportExcel,
  exportReportCSV,
} from '../../utils/exportDocs.js';
import { LoadingSpinner, PageHeader } from '../../components/UI.jsx';

const REPORT_TYPES = [
  { key: 'daily-collection', label: 'Daily Collection Report' },
  { key: 'weekly-collection', label: 'Weekly Collection Report' },
  { key: 'monthly-collection', label: 'Monthly Collection Report' },
  { key: 'yearly-financial', label: 'Yearly Financial Report' },
  { key: 'total-lending', label: 'Total Lending Report' },
  { key: 'outstanding-loans', label: 'Outstanding Loan Report' },
  { key: 'interest-income', label: 'Interest Income Report' },
  { key: 'customer-ledger', label: 'Customer-wise Ledger' },
  { key: 'transactions', label: 'Transaction Report' },
  { key: 'overdue-loans', label: 'Overdue Loan Report' },
  { key: 'completed-loans', label: 'Completed Loan Report' },
];

export default function ReportsPage() {
  const { enterprise } = useAuth();
  const [type, setType] = useState('monthly-collection');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      if (from) p.set('from', from);
      if (to) p.set('to', to);
      const res = await api(`/api/reports/${type}?${p.toString()}`);
      setReport(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [type, from, to]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Financial Analytics"
        subtitle="Generate custom financial reports and export in PDF, Excel, or CSV format."
        actions={
          report && (
            <>
              <button onClick={() => exportReportPDF(report, enterprise)} className="btn-secondary">
                <FileText className="w-4 h-4 text-rose-600" /> Export PDF
              </button>
              <button onClick={() => exportReportExcel(report)} className="btn-secondary">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Export Excel
              </button>
              <button onClick={() => exportReportCSV(report)} className="btn-primary">
                <FileDown className="w-4 h-4" /> Export CSV
              </button>
            </>
          )
        }
      />

      <div className="card p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="label">Report Type</label>
          <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
            {REPORT_TYPES.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">From Date</label>
          <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label className="label">To Date</label>
          <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {report?.summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Object.entries(report.summary).map(([k, v]) => (
            <div key={k} className="card p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-500">{titleCase(k)}</p>
              <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                {typeof v === 'number' ? v.toLocaleString('en-IN') : v}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="card overflow-x-auto">
        {loading ? (
          <LoadingSpinner />
        ) : !report || report.rows.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-400">
            No matching data for the selected report & period.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
              <tr>
                {report.columns.map((c) => (
                  <th key={c} className="px-4 py-3 text-left whitespace-nowrap">
                    {titleCase(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {report.rows.map((r, i) => (
                <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  {report.columns.map((c) => (
                    <td key={c} className="px-4 py-2.5 text-xs whitespace-nowrap">
                      {String(r[c] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

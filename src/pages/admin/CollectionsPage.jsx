import React, { useEffect, useState, useCallback } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  AlertTriangle,
  Wallet,
  Bell,
  Check,
  X,
} from 'lucide-react';
import { api } from '../../utils/api.js';
import { formatCurrency, formatDate, titleCase } from '../../utils/format.js';
import { KpiCard, LoadingSpinner, PageHeader, StatusBadge } from '../../components/UI.jsx';

export default function CollectionsPage() {
  const [data, setData] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('overdue');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sum, reqs] = await Promise.all([
        api('/api/collections/summary'),
        api('/api/collections/requests'),
      ]);
      setData(sum);
      setRequests(reqs);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const sendReminder = async (row) => {
    await api('/api/admin/notifications/send-reminder', {
      method: 'POST',
      body: {
        customer_id: row.customer_id,
        loan_id: row.loan_id,
        title: `Installment Reminder — ${row.loan_ref}`,
        message: `Dear ${row.customer_name}, installment #${row.installment_no} of ${formatCurrency(row.total_due - row.paid_amount)} due on ${formatDate(row.due_date)} is awaiting payment.`,
      },
    });
    alert(`Reminder sent to ${row.customer_name}`);
  };

  const reviewRequest = async (id, action) => {
    const notes = action === 'reject' ? prompt('Reason for rejection (optional):') || '' : 'Verified and posted';
    try {
      await api(`/api/collections/requests/${id}/review`, {
        method: 'POST',
        body: { action, review_notes: notes },
      });
      await load();
    } catch (err) {
      alert(err.message);
    }
  };

  if (loading) return <LoadingSpinner />;
  if (!data) return null;

  const { metrics, upcoming, overdue } = data;
  const pendingReqs = requests.filter((r) => r.status === 'pending');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Collections & Repayments"
        subtitle="Track today's targets, overdue dues, upcoming installments, and customer payment confirmations."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard
          title="Today Expected"
          value={formatCurrency(metrics.today_expected)}
          subtitle={`${metrics.today_expected_count} due today`}
          icon={CalendarClock}
          tone="sky"
        />
        <KpiCard
          title="Today Collected"
          value={formatCurrency(metrics.today_actual)}
          subtitle={`${metrics.today_actual_count} received`}
          icon={CheckCircle2}
          tone="brand"
        />
        <KpiCard
          title="Pending Dues"
          value={formatCurrency(metrics.pending_amount)}
          subtitle={`${metrics.pending_count} installments`}
          icon={Wallet}
          tone="indigo"
        />
        <KpiCard
          title="Overdue Dues"
          value={formatCurrency(metrics.overdue_amount)}
          subtitle={`${metrics.overdue_count} overdue`}
          icon={AlertTriangle}
          tone="rose"
        />
        <KpiCard
          title="Monthly Collected"
          value={formatCurrency(metrics.monthly_collected)}
          subtitle={`Int: ${formatCurrency(metrics.monthly_interest)}`}
          icon={CheckCircle2}
          tone="brand"
        />
      </div>

      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        {[
          { k: 'overdue', label: `Overdue (${overdue.length})` },
          { k: 'upcoming', label: `Upcoming (${upcoming.length})` },
          { k: 'requests', label: `Payment Requests (${pendingReqs.length} pending)` },
        ].map((t) => (
          <button
            key={t.k}
            onClick={() => setTab(t.k)}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition ${
              tab === t.k
                ? 'border-brand-600 text-brand-600 dark:text-brand-400'
                : 'border-transparent text-slate-500'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {(tab === 'overdue' || tab === 'upcoming') && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Customer</th>
                <th className="px-4 py-3 text-left">Loan Ref</th>
                <th className="px-4 py-3 text-left">Inst #</th>
                <th className="px-4 py-3 text-left">Due Date</th>
                <th className="px-4 py-3 text-right">Due Amount</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Reminder</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(tab === 'overdue' ? overdue : upcoming).map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900 dark:text-white">{row.customer_name}</p>
                    <p className="text-xs text-slate-400">{row.customer_mobile}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-brand-600">{row.loan_ref}</td>
                  <td className="px-4 py-3 text-xs">#{row.installment_no}</td>
                  <td className="px-4 py-3 text-xs">{formatDate(row.due_date)}</td>
                  <td className="px-4 py-3 text-right font-bold">
                    {formatCurrency(row.total_due - row.paid_amount)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={row.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => sendReminder(row)}
                      className="btn-secondary py-1.5 px-3 text-xs"
                    >
                      <Bell className="w-3.5 h-3.5" /> Remind
                    </button>
                  </td>
                </tr>
              ))}
              {(tab === 'overdue' ? overdue : upcoming).length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-400">
                    Nothing in this queue right now.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'requests' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Customer</th>
                <th className="px-4 py-3 text-left">Loan Ref</th>
                <th className="px-4 py-3 text-left">Method / Ref</th>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {requests.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium">{r.customer_name}</td>
                  <td className="px-4 py-3 font-mono text-xs text-brand-600">{r.loan_ref}</td>
                  <td className="px-4 py-3 text-xs">
                    {titleCase(r.payment_method)} {r.reference_no ? `• ${r.reference_no}` : ''}
                  </td>
                  <td className="px-4 py-3 text-xs">{formatDate(r.payment_date)}</td>
                  <td className="px-4 py-3 text-right font-bold">{formatCurrency(r.amount)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {r.status === 'pending' && (
                      <>
                        <button
                          onClick={() => reviewRequest(r.id, 'approve')}
                          className="btn-primary py-1 px-2.5 text-xs mr-1.5"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          onClick={() => reviewRequest(r.id, 'reject')}
                          className="btn-danger py-1 px-2.5 text-xs"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

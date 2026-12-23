import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Landmark, Wallet, CalendarClock, IndianRupee, ArrowRight, Download } from 'lucide-react';
import { api } from '../../utils/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatCurrency, formatDate, titleCase } from '../../utils/format.js';
import { exportReceiptPDF } from '../../utils/exportDocs.js';
import { KpiCard, LoadingSpinner, StatusBadge } from '../../components/UI.jsx';
import PayNowModal from '../../components/PayNowModal.jsx';

export default function CustomerHomePage() {
  const { user, enterprise } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [payLoan, setPayLoan] = useState(null);
  const [payAmt, setPayAmt] = useState(null);

  const load = () => {
    setLoading(true);
    api('/api/dashboard/customer')
      .then(setData)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) return <LoadingSpinner />;
  if (!data) return null;

  const { summary, next_due, loans, recent_transactions } = data;

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-brand-700 via-brand-800 to-navy-900 text-white p-6 shadow-soft">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-200">
          Welcome back, {user?.name}
        </p>
        <p className="text-xs text-emerald-100/80 mt-0.5">{user?.customer_code}</p>
        <div className="mt-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs text-emerald-100/80">Total Remaining Balance</p>
            <p className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-1">
              {formatCurrency(summary.remaining_outstanding)}
            </p>
          </div>
          {next_due && (
            <div className="rounded-xl bg-white/10 border border-white/15 px-4 py-3 backdrop-blur-sm flex items-center justify-between gap-4">
              <div>
                <p className="text-[11px] text-emerald-200 font-semibold uppercase">Next Repayment Due</p>
                <p className="text-lg font-bold mt-0.5">
                  {formatCurrency(next_due.total_due - next_due.paid_amount)}
                </p>
                <p className="text-xs text-emerald-100/80">
                  {formatDate(next_due.due_date)} • {next_due.loan_ref}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const target = loans.find((l) => l.id === next_due.loan_id);
                  if (target) {
                    setPayAmt(next_due.total_due - next_due.paid_amount);
                    setPayLoan(target);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-white text-brand-700 font-bold text-xs shadow hover:bg-emerald-50 transition shrink-0"
              >
                Pay Now
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KpiCard title="Total Borrowed" value={formatCurrency(summary.total_borrowed)} icon={Landmark} tone="brand" />
        <KpiCard title="Total Repaid" value={formatCurrency(summary.total_repaid)} icon={IndianRupee} tone="sky" />
        <KpiCard title="Pending Interest" value={formatCurrency(summary.pending_interest)} icon={Wallet} tone="amber" />
        <KpiCard
          title="Active Loans"
          value={summary.active_loans}
          subtitle={`${summary.completed_loans} completed`}
          icon={CalendarClock}
          tone="indigo"
        />
      </div>

      {/* Active Loans Preview */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">My Loans</h2>
          <Link to="/my-loans" className="text-xs font-semibold text-brand-600 flex items-center gap-1">
            View All <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {loans.slice(0, 4).map((l) => {
            const pct = l.total_payable > 0 ? Math.min(100, Math.round((l.total_paid / l.total_payable) * 100)) : 0;
            return (
              <Link
                key={l.id}
                to={`/loans/${l.id}`}
                className="card p-5 hover:border-brand-500 transition block"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-bold text-brand-600 dark:text-brand-400">
                    {l.loan_ref}
                  </span>
                  <StatusBadge status={l.status} />
                </div>
                <div className="mt-3 flex items-baseline justify-between">
                  <span className="text-xl font-bold text-slate-900 dark:text-white">
                    {formatCurrency(l.total_outstanding)}
                  </span>
                  <span className="text-xs text-slate-500">
                    of {formatCurrency(l.total_payable)}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-navy-950 mt-3 overflow-hidden">
                  <div className="h-full bg-brand-600 rounded-full" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-xs text-slate-500 mt-2">
                  {l.interest_rate}% {titleCase(l.interest_method)} • {pct}% repaid
                </p>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Recent Payments */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Recent Transactions</h2>
          <Link to="/history" className="text-xs font-semibold text-brand-600">
            Full History
          </Link>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {recent_transactions.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-400">No transactions yet.</p>
          ) : (
            recent_transactions.map((t) => (
              <div key={t.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {titleCase(t.txn_type)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {t.loan_ref} • {formatDate(t.txn_date)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-sm text-slate-900 dark:text-white">
                    {formatCurrency(t.amount)}
                  </span>
                  <button
                    onClick={() => exportReceiptPDF({ ...t, customer_name: user.name, customer_code: user.customer_code, customer_mobile: user.mobile }, enterprise)}
                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300"
                    title="Receipt"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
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

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Landmark,
  TrendingUp,
  IndianRupee,
  Users,
  AlertTriangle,
  CheckCircle2,
  CalendarClock,
  Wallet,
  ArrowUpRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../../utils/api.js';
import { formatCurrency, formatDate, titleCase } from '../../utils/format.js';
import { KpiCard, LoadingSpinner, PageHeader, StatusBadge } from '../../components/UI.jsx';

const PIE_COLORS = ['#128666', '#6366f1', '#f43f5e', '#0ea5e9', '#f59e0b', '#64748b'];

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api('/api/dashboard/enterprise')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner label="Loading financial overview..." />;
  if (!data) return null;

  const { kpis, charts, recent_transactions } = data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Enterprise Dashboard"
        subtitle="Real-time lending portfolio, collections, interest income, and risk metrics."
        actions={
          <>
            <Link to="/collections" className="btn-secondary">
              <CalendarClock className="w-4 h-4" /> Collections
            </Link>
            <Link to="/loans" className="btn-primary">
              <Landmark className="w-4 h-4" /> Manage Loans
            </Link>
          </>
        }
      />

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="Total Money Lent"
          value={formatCurrency(kpis.total_lent)}
          subtitle={`${kpis.active_loans} active • ${kpis.completed_loans} completed`}
          icon={Landmark}
          tone="brand"
        />
        <KpiCard
          title="Outstanding Principal"
          value={formatCurrency(kpis.outstanding_principal)}
          subtitle={`Total due: ${formatCurrency(kpis.total_outstanding)}`}
          icon={Wallet}
          tone="indigo"
        />
        <KpiCard
          title="Interest Collected"
          value={formatCurrency(kpis.total_interest_collected)}
          subtitle={`This month: ${formatCurrency(kpis.monthly_interest)}`}
          icon={TrendingUp}
          tone="sky"
        />
        <KpiCard
          title="Total Repayments"
          value={formatCurrency(kpis.total_repayments_received)}
          subtitle={`Active customers: ${kpis.active_customers}`}
          icon={IndianRupee}
          tone="brand"
        />
      </div>

      {/* Operational KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Today's Collections"
          value={formatCurrency(kpis.today_collections)}
          subtitle={`${kpis.today_collection_count} payment(s) today`}
          icon={CheckCircle2}
          tone="brand"
        />
        <KpiCard
          title="Monthly Collections"
          value={formatCurrency(kpis.monthly_collections)}
          subtitle="Current month inflow"
          icon={CalendarClock}
          tone="sky"
        />
        <KpiCard
          title="Overdue Payments"
          value={formatCurrency(kpis.overdue_amount)}
          subtitle={`${kpis.overdue_installments} overdue installment(s)`}
          icon={AlertTriangle}
          tone="rose"
        />
        <KpiCard
          title="Active Customers"
          value={kpis.active_customers}
          subtitle={`${kpis.pending_loans} pending loan(s) • ${kpis.pending_payment_requests} req`}
          icon={Users}
          tone="amber"
        />
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="card p-5 xl:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Monthly Lending vs Collections
              </h2>
              <p className="text-xs text-slate-500">Last 6 months disbursement & repayment flow</p>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.monthly} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                <Tooltip formatter={(val) => formatCurrency(val)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="lending" name="Disbursed" fill="#0f172a" radius={[6, 6, 0, 0]} />
                <Bar dataKey="collections" name="Collected" fill="#128666" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Loan Status Distribution
          </h2>
          <p className="text-xs text-slate-500 mb-3">Breakdown across all loan records</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={charts.distribution}
                  dataKey="count"
                  nameKey="status"
                  cx="50%"
                  cy="45%"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={3}
                >
                  {charts.distribution.map((entry, idx) => (
                    <Cell key={entry.status} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v, name) => [`${v} loan(s)`, titleCase(name)]} />
                <Legend formatter={(v) => titleCase(v)} wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="card p-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Interest Income</h2>
          <p className="text-xs text-slate-500 mb-4">Monthly realized interest earnings</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.monthly}>
                <defs>
                  <linearGradient id="intGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#128666" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#128666" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                <Tooltip formatter={(v) => formatCurrency(v)} />
                <Area
                  type="monotone"
                  dataKey="interest"
                  name="Interest Earned"
                  stroke="#128666"
                  strokeWidth={2.5}
                  fill="url(#intGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Customer Repayment Performance
          </h2>
          <p className="text-xs text-slate-500 mb-4">Repaid vs remaining balance (top borrowers)</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.performance} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 12 }} width={65} />
                <Tooltip formatter={(v) => formatCurrency(v)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="paid" name="Paid" stackId="a" fill="#128666" radius={[0, 0, 0, 0]} />
                <Bar dataKey="outstanding" name="Outstanding" stackId="a" fill="#cbd5e1" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Recent Transactions</h2>
          <Link
            to="/transactions"
            className="text-xs font-semibold text-brand-600 hover:underline flex items-center gap-1"
          >
            View All Ledger <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">Txn ID</th>
                <th className="px-5 py-3 text-left font-semibold">Customer</th>
                <th className="px-5 py-3 text-left font-semibold">Loan Ref</th>
                <th className="px-5 py-3 text-left font-semibold">Type</th>
                <th className="px-5 py-3 text-left font-semibold">Date</th>
                <th className="px-5 py-3 text-right font-semibold">Amount</th>
                <th className="px-5 py-3 text-left font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {recent_transactions.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900 dark:text-white">
                    {t.txn_code}
                  </td>
                  <td className="px-5 py-3">
                    <p className="font-medium text-slate-900 dark:text-white">{t.customer_name}</p>
                    <p className="text-xs text-slate-400">{t.customer_code}</p>
                  </td>
                  <td className="px-5 py-3 text-xs font-mono text-brand-600 dark:text-brand-400">
                    {t.loan_ref}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">
                    {titleCase(t.txn_type)}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-500">{formatDate(t.txn_date)}</td>
                  <td className="px-5 py-3 text-right font-semibold text-slate-900 dark:text-white">
                    {formatCurrency(t.amount)}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge status={t.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

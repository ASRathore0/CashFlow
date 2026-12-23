import React, { useEffect, useState, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  IndianRupee,
  CheckCircle2,
  XCircle,
  Lock,
  Award,
  Bell,
} from 'lucide-react';
import { api } from '../../utils/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatCurrency, formatDate, titleCase } from '../../utils/format.js';
import {
  exportLoanAgreementPDF,
  exportClosureCertificatePDF,
  exportReceiptPDF,
} from '../../utils/exportDocs.js';
import { KpiCard, LoadingSpinner, PageHeader, StatusBadge } from '../../components/UI.jsx';
import RecordRepaymentModal from '../../components/RecordRepaymentModal.jsx';
import PayNowModal from '../../components/PayNowModal.jsx';

export default function LoanDetailPage() {
  const { id } = useParams();
  const { user, enterprise } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [repayOpen, setRepayOpen] = useState(false);
  const [payNowOpen, setPayNowOpen] = useState(false);
  const [tab, setTab] = useState('schedule');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api(`/api/loans/${id}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAction = async (action) => {
    if (!confirm(`Confirm action: ${action.toUpperCase()} this loan?`)) return;
    try {
      await api(`/api/loans/${id}/action`, { method: 'POST', body: { action } });
      await load();
    } catch (err) {
      alert(err.message);
    }
  };

  const sendReminder = async () => {
    if (!data?.loan) return;
    await api('/api/admin/notifications/send-reminder', {
      method: 'POST',
      body: {
        customer_id: data.loan.customer_id,
        loan_id: data.loan.id,
        title: `Repayment Reminder — ${data.loan.loan_ref}`,
        message: `Dear ${data.loan.customer_name}, please clear your pending balance of ${formatCurrency(data.loan.total_outstanding)} for loan ${data.loan.loan_ref}.`,
      },
    });
    alert('Reminder notification dispatched.');
  };

  if (loading) return <LoadingSpinner />;
  if (!data) return <div className="p-8 text-center">Loan not found</div>;

  const { loan, schedule, transactions } = data;
  const isAdmin = user?.role === 'admin';
  const canPay = ['active', 'partially_paid', 'overdue'].includes(loan.status);
  const pctPaid = loan.total_payable > 0 ? Math.min(100, Math.round((loan.total_paid / loan.total_payable) * 100)) : 0;

  return (
    <div className="space-y-6">
      <Link
        to={user?.role === 'customer' ? '/my-loans' : '/loans'}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-600"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Loans
      </Link>

      <PageHeader
        title={
          <span className="flex items-center gap-3 flex-wrap">
            <span className="font-mono">{loan.loan_ref}</span>
            <StatusBadge status={loan.status} />
            {loan.terms_locked ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500">
                <Lock className="w-3 h-3" /> Terms Locked
              </span>
            ) : null}
          </span>
        }
        subtitle={`${loan.customer_name} (${loan.customer_code}) • ${loan.interest_rate}% ${titleCase(loan.interest_method)} • ${loan.duration_value} ${loan.duration_unit}`}
        actions={
          <>
            <button
              onClick={() => exportLoanAgreementPDF(loan, schedule, enterprise)}
              className="btn-secondary"
            >
              <Download className="w-4 h-4" /> Agreement PDF
            </button>
            {loan.status === 'completed' && (
              <button
                onClick={() => exportClosureCertificatePDF(loan, enterprise)}
                className="btn-secondary"
              >
                <Award className="w-4 h-4" /> Closure Cert
              </button>
            )}
            {user?.role === 'customer' && canPay && (
              <button onClick={() => setPayNowOpen(true)} className="btn-primary">
                <IndianRupee className="w-4 h-4" /> Pay Now
              </button>
            )}
            {user?.role !== 'customer' && canPay && (
              <>
                <button onClick={sendReminder} className="btn-secondary">
                  <Bell className="w-4 h-4" /> Remind
                </button>
                <button onClick={() => setRepayOpen(true)} className="btn-primary">
                  <IndianRupee className="w-4 h-4" /> Record Payment
                </button>
              </>
            )}
            {isAdmin && loan.status === 'pending' && (
              <>
                <button onClick={() => handleAction('approve')} className="btn-secondary">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Approve
                </button>
                <button onClick={() => handleAction('disburse')} className="btn-primary">
                  Disburse Now
                </button>
                <button onClick={() => handleAction('reject')} className="btn-danger">
                  <XCircle className="w-4 h-4" /> Reject
                </button>
              </>
            )}
            {isAdmin && loan.status === 'approved' && (
              <button onClick={() => handleAction('disburse')} className="btn-primary">
                Disburse Funds
              </button>
            )}
          </>
        }
      />

      {/* Transparent Financial Breakdown */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Principal Amount"
          value={formatCurrency(loan.principal_amount)}
          subtitle={`Out: ${formatCurrency(loan.outstanding_principal)}`}
          tone="brand"
        />
        <KpiCard
          title="Interest Amount"
          value={formatCurrency(loan.total_interest)}
          subtitle={`Out: ${formatCurrency(loan.outstanding_interest)}`}
          tone="sky"
        />
        <KpiCard
          title="Total Fees / Charges"
          value={formatCurrency((loan.processing_fee || 0) + (loan.additional_charges || 0))}
          subtitle={`Out: ${formatCurrency(loan.outstanding_fees)}`}
          tone="amber"
        />
        <KpiCard
          title="Total Outstanding"
          value={formatCurrency(loan.total_outstanding)}
          subtitle={`Paid: ${formatCurrency(loan.total_paid)} (${pctPaid}%)`}
          tone={loan.status === 'overdue' ? 'rose' : 'indigo'}
        />
      </div>

      {/* Progress Bar */}
      <div className="card p-5">
        <div className="flex items-center justify-between text-sm mb-2">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            Repayment Progress
          </span>
          <span className="font-bold text-brand-600 dark:text-brand-400">
            {pctPaid}% settled ({formatCurrency(loan.total_paid)} / {formatCurrency(loan.total_payable)})
          </span>
        </div>
        <div className="h-3 rounded-full bg-slate-100 dark:bg-navy-950 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-brand-500 to-emerald-400 transition-all"
            style={{ width: `${pctPaid}%` }}
          />
        </div>
      </div>

      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
        {[
          { k: 'schedule', label: `Repayment Schedule (${schedule.length})` },
          { k: 'ledger', label: `Loan Ledger (${transactions.length})` },
        ].map((t) => (
          <button
            key={t.k}
            onClick={() => setTab(t.k)}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition ${
              tab === t.k
                ? 'border-brand-600 text-brand-600 dark:text-brand-400'
                : 'border-transparent text-slate-500'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'schedule' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">#</th>
                <th className="px-4 py-3 text-left">Due Date</th>
                <th className="px-4 py-3 text-right">Principal</th>
                <th className="px-4 py-3 text-right">Interest</th>
                <th className="px-4 py-3 text-right">Total Due</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-left">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {schedule.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-semibold">{s.installment_no}</td>
                  <td className="px-4 py-3 text-xs">{formatDate(s.due_date)}</td>
                  <td className="px-4 py-3 text-right">{formatCurrency(s.principal_due)}</td>
                  <td className="px-4 py-3 text-right">{formatCurrency(s.interest_due)}</td>
                  <td className="px-4 py-3 text-right font-semibold">{formatCurrency(s.total_due)}</td>
                  <td className="px-4 py-3 text-right text-brand-600 dark:text-brand-400">
                    {formatCurrency(s.paid_amount)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={s.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Txn ID</th>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Type</th>
                <th className="px-4 py-3 text-left">Method</th>
                <th className="px-4 py-3 text-right">Principal</th>
                <th className="px-4 py-3 text-right">Interest</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {transactions.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold">{t.txn_code}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{formatDate(t.txn_date)}</td>
                  <td className="px-4 py-3 text-xs">{titleCase(t.txn_type)}</td>
                  <td className="px-4 py-3 text-xs">{titleCase(t.payment_method)}</td>
                  <td className="px-4 py-3 text-right text-xs">{formatCurrency(t.principal_component)}</td>
                  <td className="px-4 py-3 text-right text-xs">{formatCurrency(t.interest_component)}</td>
                  <td className="px-4 py-3 text-right font-semibold">{formatCurrency(t.amount)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={t.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() =>
                        exportReceiptPDF(
                          {
                            ...t,
                            customer_name: loan.customer_name,
                            customer_code: loan.customer_code,
                            customer_mobile: loan.customer_mobile,
                            loan_ref: loan.loan_ref,
                            total_outstanding: loan.total_outstanding,
                          },
                          enterprise
                        )
                      }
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

      <RecordRepaymentModal
        open={repayOpen}
        onClose={() => setRepayOpen(false)}
        loan={loan}
        onSuccess={load}
      />
      <PayNowModal
        open={payNowOpen}
        onClose={() => setPayNowOpen(false)}
        loan={loan}
        onSuccess={load}
      />
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Landmark, ChevronRight } from 'lucide-react';
import { api } from '../../utils/api.js';
import { formatCurrency, formatDate, titleCase } from '../../utils/format.js';
import { EmptyState, LoadingSpinner, PageHeader, StatusBadge } from '../../components/UI.jsx';
import PayNowModal from '../../components/PayNowModal.jsx';

export default function CustomerLoansPage() {
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payLoan, setPayLoan] = useState(null);

  const load = () => {
    setLoading(true);
    api('/api/loans')
      .then(setLoans)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <PageHeader title="My Loans" subtitle="View active and completed loans, interest rates, and repayment progress." />

      {loans.length === 0 ? (
        <div className="card">
          <EmptyState icon={Landmark} title="No loans yet" description="Your loans will appear here once issued." />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {loans.map((l) => {
            const pct = l.total_payable > 0 ? Math.min(100, Math.round((l.total_paid / l.total_payable) * 100)) : 0;
            const canPay = ['active', 'partially_paid', 'overdue'].includes(l.status);
            return (
              <div key={l.id} className="card p-5 hover:border-brand-500 transition flex flex-col">
                <div className="flex items-center justify-between">
                  <Link to={`/loans/${l.id}`} className="font-mono font-bold text-brand-600 dark:text-brand-400 hover:underline">
                    {l.loan_ref}
                  </Link>
                  <StatusBadge status={l.status} />
                </div>
                <div className="grid grid-cols-2 gap-3 mt-4 text-xs">
                  <div>
                    <p className="text-slate-400">Loan Amount</p>
                    <p className="font-bold text-sm text-slate-900 dark:text-white">{formatCurrency(l.principal_amount)}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Remaining Balance</p>
                    <p className="font-bold text-sm text-brand-600 dark:text-brand-400">{formatCurrency(l.total_outstanding)}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Interest Rate</p>
                    <p className="font-semibold text-slate-700 dark:text-slate-200">{l.interest_rate}% ({titleCase(l.interest_method)})</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Start / Duration</p>
                    <p className="font-semibold text-slate-700 dark:text-slate-200">{formatDate(l.disbursement_date)} • {l.duration_value} {l.duration_unit}</p>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-navy-950 mt-4 overflow-hidden">
                  <div className="h-full bg-brand-600 rounded-full" style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 text-xs font-semibold">
                  <Link to={`/loans/${l.id}`} className="text-brand-600 inline-flex items-center hover:underline">
                    Schedule <ChevronRight className="w-4 h-4" />
                  </Link>
                  {canPay && (
                    <button
                      type="button"
                      onClick={() => setPayLoan(l)}
                      className="btn-primary py-1.5 px-3.5 text-xs"
                    >
                      Pay Now
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PayNowModal
        open={!!payLoan}
        onClose={() => setPayLoan(null)}
        loan={payLoan}
        onSuccess={load}
      />
    </div>
  );
}

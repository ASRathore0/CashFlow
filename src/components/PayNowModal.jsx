import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Download,
  Landmark,
  Lock,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { Modal } from './UI.jsx';
import { api } from '../utils/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { formatCurrency } from '../utils/format.js';
import { exportReceiptPDF } from '../utils/exportDocs.js';

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function PayNowModal({ open, onClose, loan, initialAmount = null, onSuccess }) {
  const { user, enterprise } = useAuth();
  const [config, setConfig] = useState(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('upi');
  const [upiVpa, setUpiVpa] = useState('');
  const [cardLast4, setCardLast4] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    if (!open || !loan) return;
    const defaultAmt =
      initialAmount !== null && Number(initialAmount) > 0
        ? Math.min(Number(initialAmount), Number(loan.total_outstanding))
        : Math.min(
            Number(loan.installment_amount) || Number(loan.total_outstanding),
            Number(loan.total_outstanding)
          );
    setAmount(String(Math.round(defaultAmt * 100) / 100));
    setMethod('upi');
    setUpiVpa('');
    setCardLast4('');
    setError('');
    setReceipt(null);
    api('/api/collections/payment-config').then(setConfig).catch(() => {});
  }, [open, loan, initialAmount]);

  const allocation = useMemo(() => {
    if (!loan) return { fee: 0, interest: 0, principal: 0 };
    const amt = Number(amount) || 0;
    const fee = Math.min(amt, Number(loan.outstanding_fees) || 0);
    let rem = amt - fee;
    const interest = Math.min(rem, Number(loan.outstanding_interest) || 0);
    rem -= interest;
    const principal = Math.min(rem, Number(loan.outstanding_principal) || 0);
    return {
      fee: Math.round(fee * 100) / 100,
      interest: Math.round(interest * 100) / 100,
      principal: Math.round(principal * 100) / 100,
    };
  }, [loan, amount]);

  if (!loan) return null;

  const handlePay = async (e) => {
    e.preventDefault();
    setError('');
    const numAmt = Number(amount);
    if (!numAmt || numAmt <= 0) return setError('Enter a valid amount');
    if (numAmt > Number(loan.total_outstanding) + 0.05) {
      return setError(`Maximum payable amount is ${formatCurrency(loan.total_outstanding)}`);
    }

    setBusy(true);
    try {
      const init = await api('/api/collections/self-pay/initiate', {
        method: 'POST',
        body: { loan_id: loan.id, amount: numAmt },
      });

      if (init.mode === 'razorpay') {
        const ok = await loadRazorpayScript();
        if (!ok) throw new Error('Could not load Razorpay Checkout');
        const rzp = new window.Razorpay({
          key: init.key_id,
          amount: init.amount_paise,
          currency: init.currency,
          name: 'CashFlow',
          description: `Loan repayment for ${loan.loan_ref}`,
          order_id: init.order_id,
          prefill: {
            name: user?.name || '',
            email: user?.email || '',
            contact: user?.mobile || '',
          },
          theme: { color: '#128666' },
          handler: async (response) => {
            try {
              const verified = await api('/api/collections/self-pay/verify', {
                method: 'POST',
                body: {
                  loan_id: loan.id,
                  amount: numAmt,
                  payment_method: method,
                  mode: 'razorpay',
                  order_id: response.razorpay_order_id,
                  payment_id: response.razorpay_payment_id,
                  signature: response.razorpay_signature,
                },
              });
              setReceipt(verified);
              onSuccess?.(verified);
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          },
          modal: {
            ondismiss: () => setBusy(false),
          },
        });
        rzp.open();
        return;
      }

      // Built-in instant checkout
      const paymentId = `CF-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const verified = await api('/api/collections/self-pay/verify', {
        method: 'POST',
        body: {
          loan_id: loan.id,
          amount: numAmt,
          payment_method: method,
          mode: 'instant',
          order_id: init.order_id,
          payment_id: paymentId,
          upi_vpa: method === 'upi' ? upiVpa.trim() : cardLast4 ? `•••• ${cardLast4.slice(-4)}` : '',
        },
      });
      setReceipt(verified);
      onSuccess?.(verified);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={receipt ? 'Payment Successful' : `Pay Loan — ${loan.loan_ref}`}
      maxWidth="max-w-lg"
    >
      {receipt ? (
        <div className="text-center py-2 space-y-5">
          <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Amount Paid
            </p>
            <p className="text-3xl font-extrabold text-slate-900 dark:text-white mt-1">
              {formatCurrency(receipt.transaction.amount)}
            </p>
            <p className="text-xs text-slate-500 mt-1.5 font-mono">
              Txn: {receipt.transaction.txn_code}
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-xs space-y-2 text-left">
            <div className="flex justify-between">
              <span className="text-slate-500">Loan Reference</span>
              <span className="font-mono font-semibold">{loan.loan_ref}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Principal / Interest / Fees</span>
              <span className="font-semibold">
                {formatCurrency(receipt.transaction.principal_component)} /{' '}
                {formatCurrency(receipt.transaction.interest_component)} /{' '}
                {formatCurrency(receipt.transaction.fee_component)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
              <span className="text-slate-500">Remaining Balance</span>
              <span className="font-bold text-brand-600 dark:text-brand-400">
                {formatCurrency(receipt.loan.total_outstanding)}
              </span>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => exportReceiptPDF(receipt.transaction, enterprise)}
              className="btn-secondary flex-1"
            >
              <Download className="w-4 h-4" /> Download Receipt PDF
            </button>
            <button type="button" onClick={onClose} className="btn-primary flex-1">
              Done
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handlePay} className="space-y-4">
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-brand-700 to-brand-600 text-white flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-emerald-100/90 font-semibold">
                Remaining Balance
              </p>
              <p className="text-2xl font-extrabold mt-0.5">
                {formatCurrency(loan.total_outstanding)}
              </p>
            </div>
            <ShieldCheck className="w-8 h-8 text-emerald-200/80" />
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs">
              {error}
            </div>
          )}

          <div>
            <label className="label">Amount to Pay (₹)</label>
            <input
              type="number"
              step="0.01"
              min="1"
              max={loan.total_outstanding}
              className="input text-lg font-bold py-3"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
            <div className="flex flex-wrap gap-2 mt-2">
              {Number(loan.installment_amount) > 0 &&
                Number(loan.installment_amount) < Number(loan.total_outstanding) && (
                  <button
                    type="button"
                    onClick={() => setAmount(String(loan.installment_amount))}
                    className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 dark:bg-navy-800 hover:bg-brand-50 hover:text-brand-700 text-slate-700 dark:text-slate-200 transition"
                  >
                    Next EMI ({formatCurrency(loan.installment_amount)})
                  </button>
                )}
              <button
                type="button"
                onClick={() => setAmount(String(loan.total_outstanding))}
                className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 dark:bg-navy-800 hover:bg-brand-50 hover:text-brand-700 text-slate-700 dark:text-slate-200 transition"
              >
                Full Settlement ({formatCurrency(loan.total_outstanding)})
              </button>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-brand-50/70 dark:bg-brand-950/30 border border-brand-200/70 dark:border-brand-800">
            <p className="text-[10px] font-bold uppercase text-brand-700 dark:text-brand-300 mb-1">
              Payment Breakdown
            </p>
            <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-200">
              <span>Fees: <strong>{formatCurrency(allocation.fee)}</strong></span>
              <span>Interest: <strong>{formatCurrency(allocation.interest)}</strong></span>
              <span>Principal: <strong>{formatCurrency(allocation.principal)}</strong></span>
            </div>
          </div>

          <div>
            <label className="label">Choose Payment Method</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'upi', label: 'UPI', icon: Smartphone },
                { id: 'other', label: 'Card', icon: CreditCard },
                { id: 'bank_transfer', label: 'Net Bank', icon: Landmark },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMethod(id)}
                  className={`p-3 rounded-xl border text-center flex flex-col items-center gap-1 transition ${
                    method === id
                      ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-xs font-semibold">{label}</span>
                </button>
              ))}
            </div>
          </div>

          {method === 'upi' && !config?.razorpay_enabled && (
            <div>
              <label className="label">Your UPI ID (optional)</label>
              <input
                type="text"
                className="input"
                placeholder="e.g. yourname@okicici"
                value={upiVpa}
                onChange={(e) => setUpiVpa(e.target.value)}
              />
            </div>
          )}

          {method === 'other' && !config?.razorpay_enabled && (
            <div>
              <label className="label">Card Last 4 Digits (optional)</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                className="input"
                placeholder="e.g. 4242"
                value={cardLast4}
                onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, ''))}
              />
            </div>
          )}

          <button type="submit" disabled={busy} className="btn-primary w-full py-3.5 text-sm shadow-md shadow-brand-600/20">
            <Lock className="w-4 h-4" />
            {busy ? 'Processing Payment...' : `Pay ${formatCurrency(Number(amount) || 0)} Now`}
          </button>

          <p className="text-[11px] text-center text-slate-400">
            {config?.razorpay_enabled
              ? 'Secured by Razorpay Checkout'
              : 'Instant repayment updates your balance & generates a PDF receipt immediately.'}
          </p>
        </form>
      )}
    </Modal>
  );
}

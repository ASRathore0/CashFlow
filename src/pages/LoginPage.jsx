import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Smartphone,
  KeyRound,
  Sun,
  Moon,
  ArrowRight,
  Sparkles,
  Lock,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../utils/api.js';

export default function LoginPage() {
  const { login, loginWithOtp, dark, toggleDark } = useAuth();
  const [mode, setMode] = useState('password');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpMessage, setOtpMessage] = useState('');
  const [demoOtp, setDemoOtp] = useState('');
  const [resendTimer, setResendTimer] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const t = setTimeout(() => setResendTimer((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendTimer]);

  const handlePasswordLogin = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(identifier, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = async () => {
    setError('');
    setOtpMessage('');
    setDemoOtp('');
    setBusy(true);
    try {
      const data = await api('/api/auth/request-otp', {
        method: 'POST',
        body: { mobile },
      });
      setOtpSent(true);
      setOtpMessage(data.message || 'OTP sent to your mobile number');
      setResendTimer(30);
      if (data.demo_otp) {
        setDemoOtp(data.demo_otp);
        setOtp(data.demo_otp);
      } else {
        setOtp('');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await loginWithOtp(mobile, otp);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const quickLogin = async (id, pw) => {
    setError('');
    setMode('password');
    setIdentifier(id);
    setPassword(pw);
    setBusy(true);
    try {
      await login(id, pw);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-100/80 dark:bg-navy-950">
      {/* Mobile Branded Header (native fintech app style) */}
      <div className="lg:hidden relative overflow-hidden bg-gradient-to-br from-brand-700 via-brand-800 to-navy-950 text-white px-5 pt-7 pb-14 rounded-b-[2rem] shadow-lg">
        <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full bg-brand-400/25 blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 -left-10 w-40 h-40 rounded-full bg-emerald-300/15 blur-2xl pointer-events-none" />

        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/25 shadow-sm">
              <ShieldCheck className="w-5 h-5 text-emerald-200" />
            </div>
            <div>
              <p className="font-extrabold text-xl tracking-tight leading-none text-white">
                CashFlow
              </p>
              <p className="text-[11px] text-emerald-200/90 font-medium mt-0.5">
                Digital Loan &amp; Finance
              </p>
            </div>
          </div>
          <button
            onClick={toggleDark}
            className="p-2.5 rounded-xl bg-white/10 border border-white/15 text-white hover:bg-white/20 transition"
            title="Toggle theme"
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="relative z-10 mt-6">
          <h1 className="text-2xl font-extrabold tracking-tight leading-snug">
            Smart lending, simplified.
          </h1>
          <div className="flex items-center gap-3 mt-3 text-[11px] font-medium text-emerald-100/90">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/10">
              <Lock className="w-3 h-3" /> Encrypted
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/10">
              <Zap className="w-3 h-3" /> Instant OTP
            </span>
          </div>
        </div>
      </div>

      {/* Desktop Left Hero */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-gradient-to-br from-brand-700 via-brand-800 to-navy-950 text-white p-14 flex-col justify-between">
        <div className="absolute -top-24 -right-24 w-80 h-80 rounded-full bg-brand-400/20 blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-72 h-72 rounded-full bg-emerald-300/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center border border-white/20 shadow-sm">
            <ShieldCheck className="w-6 h-6 text-emerald-200" />
          </div>
          <div>
            <p className="font-extrabold text-2xl tracking-tight leading-none">CashFlow</p>
            <p className="text-xs text-emerald-200/80 mt-0.5">Digital Loan &amp; Finance Platform</p>
          </div>
        </div>

        <div className="relative z-10 max-w-lg">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-medium text-emerald-100 mb-5">
            <Sparkles className="w-3.5 h-3.5" /> Immutable Financial Ledger &amp; RBAC
          </span>
          <h1 className="text-4xl font-extrabold tracking-tight leading-tight">
            Modern lending operations, completely digitized.
          </h1>
          <p className="mt-4 text-base text-emerald-100/80 leading-relaxed">
            Manage customers, calculate flat, reducing balance, simple, monthly, or daily interest
            transparently, track daily collections, and empower borrowers with a mobile-first
            self-service portal.
          </p>
          <div className="grid grid-cols-3 gap-3 mt-8">
            {[
              { label: 'Interest Methods', val: '5 Built-in' },
              { label: 'Ledger Security', val: 'Reversal Only' },
              { label: 'Doc Exports', val: 'PDF / Excel' },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl bg-white/10 border border-white/10 p-3 backdrop-blur-sm"
              >
                <p className="text-sm font-bold text-white">{item.val}</p>
                <p className="text-[11px] text-emerald-200/80 mt-0.5">{item.label}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="relative z-10 text-xs text-emerald-200/60">
          © {new Date().getFullYear()} CashFlow. Secured with role-based access control &amp; audit
          logging.
        </p>
      </div>

      {/* Right / Overlapping Mobile Login Card */}
      <div className="flex-1 flex flex-col justify-start lg:justify-center items-center px-4 sm:px-6 lg:p-10 -mt-8 lg:mt-0 pb-8 relative">
        <button
          onClick={toggleDark}
          className="hidden lg:flex absolute top-5 right-5 p-2.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          title="Toggle theme"
        >
          {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="w-full max-w-md bg-white dark:bg-navy-900 lg:bg-transparent lg:dark:bg-transparent rounded-3xl lg:rounded-none shadow-xl lg:shadow-none border border-slate-200/80 dark:border-slate-800 lg:border-0 p-6 sm:p-8 lg:p-0 z-10">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              Welcome back
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              Sign in to your <span className="font-semibold text-brand-600 dark:text-brand-400">CashFlow</span> account
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-navy-950 border border-slate-200/70 dark:border-slate-800 mt-5">
            <button
              type="button"
              onClick={() => {
                setMode('password');
                setError('');
              }}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition ${
                mode === 'password'
                  ? 'bg-white dark:bg-navy-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <KeyRound className="w-4 h-4" /> Password
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('otp');
                setError('');
              }}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition ${
                mode === 'otp'
                  ? 'bg-white dark:bg-navy-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Smartphone className="w-4 h-4" /> Mobile OTP
            </button>
          </div>

          {error && (
            <div className="mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs sm:text-sm">
              {error}
            </div>
          )}

          {mode === 'password' ? (
            <form onSubmit={handlePasswordLogin} className="mt-5 space-y-4">
              <div>
                <label className="label">Mobile Number or Email</label>
                <input
                  type="text"
                  className="input py-3"
                  placeholder="9876543210 or admin@cashflow.in"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="label">Password</label>
                <input
                  type="password"
                  className="input py-3"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="btn-primary w-full py-3.5 text-sm shadow-md shadow-brand-600/20"
              >
                {busy ? 'Signing in...' : 'Sign In to CashFlow'} <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
              <div>
                <label className="label">Registered Mobile Number</label>
                <div className="flex gap-2">
                  <input
                    type="tel"
                    className="input py-3"
                    placeholder="e.g. 9876543210"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    onClick={handleRequestOtp}
                    disabled={busy || !mobile || resendTimer > 0}
                    className="btn-secondary whitespace-nowrap px-3.5"
                  >
                    {resendTimer > 0 ? `${resendTimer}s` : otpSent ? 'Resend' : 'Send OTP'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                  Demo: <code className="text-slate-600 dark:text-slate-300">9876543210</code> (Customer) ·{' '}
                  <code className="text-slate-600 dark:text-slate-300">9876500001</code> (Admin) ·{' '}
                  <code className="text-slate-600 dark:text-slate-300">9876500002</code> (Staff)
                </p>
              </div>
              {otpSent && (
                <>
                  {otpMessage && !demoOtp && (
                    <div className="p-3 rounded-xl bg-brand-50 dark:bg-brand-950/50 border border-brand-200 dark:border-brand-800 text-xs text-brand-800 dark:text-brand-200">
                      {otpMessage}
                    </div>
                  )}
                  {demoOtp && (
                    <div className="p-3 rounded-xl bg-brand-50 dark:bg-brand-950/50 border border-brand-200 dark:border-brand-800 text-xs text-brand-800 dark:text-brand-200">
                      OTP Code: <strong className="text-sm tracking-widest ml-1">{demoOtp}</strong>
                      <p className="text-[10px] opacity-80 mt-0.5">
                        Auto-filled. Add an SMS API key (Fast2SMS / Twilio / MSG91) in Hostinger env vars for live SMS delivery.
                      </p>
                    </div>
                  )}
                  <div>
                    <label className="label">Enter 6-digit OTP</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="input py-3 tracking-widest text-center font-bold text-lg"
                      placeholder="000000"
                      maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="btn-primary w-full py-3.5 shadow-md shadow-brand-600/20"
                  >
                    {busy ? 'Verifying...' : 'Verify & Sign In'}
                  </button>
                </>
              )}
            </form>
          )}

          <div className="mt-7 pt-5 border-t border-slate-100 dark:border-slate-800">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-2.5 text-center lg:text-left">
              Quick Demo Access
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => quickLogin('admin@cashflow.in', 'admin123')}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-navy-950 hover:border-brand-500 text-center lg:text-left transition"
              >
                <p className="text-xs font-bold text-slate-900 dark:text-white">Admin</p>
                <p className="text-[10px] text-slate-500 truncate">Full Access</p>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => quickLogin('staff@cashflow.in', 'staff123')}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-navy-950 hover:border-brand-500 text-center lg:text-left transition"
              >
                <p className="text-xs font-bold text-slate-900 dark:text-white">Staff</p>
                <p className="text-[10px] text-slate-500 truncate">Operations</p>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => quickLogin('9876543210', 'customer123')}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-navy-950 hover:border-brand-500 text-center lg:text-left transition"
              >
                <p className="text-xs font-bold text-slate-900 dark:text-white">Customer</p>
                <p className="text-[10px] text-slate-500 truncate">Portal</p>
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Brand Footer */}
        <p className="lg:hidden mt-6 text-[11px] text-slate-400 text-center flex items-center gap-1.5">
          <Lock className="w-3 h-3" /> Secured by CashFlow · © {new Date().getFullYear()}
        </p>
      </div>
    </div>
  );
}

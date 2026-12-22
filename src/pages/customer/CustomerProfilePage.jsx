import React, { useEffect, useState } from 'react';
import { ShieldCheck, FileText, MessageSquare, KeyRound, Send } from 'lucide-react';
import { api, getToken } from '../../utils/api.js';
import { formatDateTime } from '../../utils/format.js';
import { LoadingSpinner, PageHeader, StatusBadge } from '../../components/UI.jsx';

export default function CustomerProfilePage() {
  const [profile, setProfile] = useState(null);
  const [queries, setQueries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [qForm, setQForm] = useState({ subject: '', message: '' });
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '' });

  const load = async () => {
    setLoading(true);
    try {
      const [p, q] = await Promise.all([
        api('/api/customers/me/profile'),
        api('/api/admin/queries'),
      ]);
      setProfile(p);
      setQueries(q);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const raiseQuery = async (e) => {
    e.preventDefault();
    await api('/api/admin/queries', { method: 'POST', body: qForm });
    setQForm({ subject: '', message: '' });
    load();
  };

  const changePassword = async (e) => {
    e.preventDefault();
    try {
      await api('/api/auth/change-password', { method: 'POST', body: pwForm });
      alert('Password changed successfully.');
      setPwForm({ current_password: '', new_password: '' });
    } catch (err) {
      alert(err.message);
    }
  };

  if (loading) return <LoadingSpinner />;
  const { customer, documents } = profile;

  return (
    <div className="space-y-6">
      <PageHeader title="My Profile" subtitle="Personal details, uploaded KYC documents, support queries, and security." />

      <div className="card p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
        <div>
          <p className="text-xs text-slate-400 uppercase font-semibold">Full Name</p>
          <p className="font-bold mt-1">{customer.full_name}</p>
        </div>
        <div>
          <p className="text-xs text-slate-400 uppercase font-semibold">Customer ID</p>
          <p className="font-mono font-bold mt-1 text-brand-600">{customer.customer_code}</p>
        </div>
        <div>
          <p className="text-xs text-slate-400 uppercase font-semibold">Mobile</p>
          <p className="mt-1">{customer.mobile}</p>
        </div>
        <div>
          <p className="text-xs text-slate-400 uppercase font-semibold">Email</p>
          <p className="mt-1">{customer.email || '—'}</p>
        </div>
        <div>
          <p className="text-xs text-slate-400 uppercase font-semibold">KYC Status</p>
          <p className="mt-1 inline-flex items-center gap-1 font-semibold text-emerald-600">
            <ShieldCheck className="w-4 h-4" /> {customer.id_type ? `${customer.id_type} (${customer.id_number_masked})` : 'Pending'}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400 uppercase font-semibold">Address</p>
          <p className="mt-1">{customer.address || '—'}</p>
        </div>
      </div>

      {/* Documents */}
      <div className="card p-5">
        <h3 className="font-bold text-slate-900 dark:text-white mb-3">My Documents</h3>
        {documents.length === 0 ? (
          <p className="text-sm text-slate-400">No documents on file yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {documents.map((d) => (
              <div key={d.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 text-brand-600 shrink-0" />
                  <span className="text-sm font-medium truncate">{d.doc_type}</span>
                </div>
                <a
                  href={`/api/customers/${customer.id}/documents/${d.id}/file?token=${encodeURIComponent(getToken())}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary py-1 px-2.5 text-xs"
                >
                  View
                </a>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Raise Query */}
        <div className="card p-5 space-y-4">
          <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-brand-600" /> Contact Support / Raise Query
          </h3>
          <form onSubmit={raiseQuery} className="space-y-3">
            <input
              className="input"
              placeholder="Subject"
              required
              value={qForm.subject}
              onChange={(e) => setQForm({ ...qForm, subject: e.target.value })}
            />
            <textarea
              className="input"
              rows={3}
              placeholder="Describe your question or request..."
              required
              value={qForm.message}
              onChange={(e) => setQForm({ ...qForm, message: e.target.value })}
            />
            <button type="submit" className="btn-primary w-full">
              <Send className="w-4 h-4" /> Submit Query
            </button>
          </form>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
            {queries.map((q) => (
              <div key={q.id} className="py-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">{q.subject}</span>
                  <StatusBadge status={q.status} />
                </div>
                <p className="text-slate-600 dark:text-slate-300 mt-1">{q.message}</p>
                {q.admin_reply && (
                  <p className="mt-1.5 p-2 rounded-lg bg-brand-50 dark:bg-brand-950/30 text-brand-800 dark:text-brand-200">
                    <strong>Enterprise Reply:</strong> {q.admin_reply}
                  </p>
                )}
                <p className="text-[10px] text-slate-400 mt-1">{formatDateTime(q.created_at)}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Change Password */}
        <div className="card p-5 space-y-4 h-fit">
          <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-brand-600" /> Account Security
          </h3>
          <form onSubmit={changePassword} className="space-y-3">
            <div>
              <label className="label">Current Password</label>
              <input
                type="password"
                className="input"
                required
                value={pwForm.current_password}
                onChange={(e) => setPwForm({ ...pwForm, current_password: e.target.value })}
              />
            </div>
            <div>
              <label className="label">New Password</label>
              <input
                type="password"
                className="input"
                required
                minLength={6}
                value={pwForm.new_password}
                onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })}
              />
            </div>
            <button type="submit" className="btn-secondary w-full">Update Password</button>
          </form>
        </div>
      </div>
    </div>
  );
}

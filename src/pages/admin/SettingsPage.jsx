import React, { useEffect, useState } from 'react';
import { Save, Database, ShieldAlert, MessageSquare } from 'lucide-react';
import { api, getToken } from '../../utils/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatDateTime } from '../../utils/format.js';
import { LoadingSpinner, PageHeader, StatusBadge } from '../../components/UI.jsx';

export default function SettingsPage() {
  const { setEnterprise } = useAuth();
  const [tab, setTab] = useState('enterprise');
  const [settings, setSettings] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [queries, setQueries] = useState([]);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const [s, a, q] = await Promise.all([
      api('/api/admin/settings'),
      api('/api/admin/audit-logs'),
      api('/api/admin/queries'),
    ]);
    setSettings(s);
    setAuditLogs(a);
    setQueries(q);
  };

  useEffect(() => {
    load();
  }, []);

  const saveSection = async (key) => {
    setSaving(true);
    try {
      const updated = await api(`/api/admin/settings/${key}`, {
        method: 'PUT',
        body: settings[key],
      });
      if (key === 'enterprise') setEnterprise(updated);
      alert('Settings saved successfully.');
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const replyQuery = async (q) => {
    const reply = prompt(`Reply to "${q.subject}":`, q.admin_reply || '');
    if (!reply) return;
    await api(`/api/admin/queries/${q.id}/reply`, {
      method: 'POST',
      body: { admin_reply: reply, status: 'resolved' },
    });
    load();
  };

  if (!settings) return <LoadingSpinner />;

  const ent = settings.enterprise || {};
  const loanDef = settings.loan_defaults || {};
  const notif = settings.notifications || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Enterprise Settings"
        subtitle="Configure business profile, default loan terms, notification channels, audit logs, and backups."
        actions={
          <a
            href={`/api/admin/backup?token=${encodeURIComponent(getToken())}`}
            className="btn-secondary"
          >
            <Database className="w-4 h-4" /> Download JSON Backup
          </a>
        }
      />

      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        {[
          { k: 'enterprise', label: 'Enterprise Profile' },
          { k: 'loans', label: 'Loan Defaults' },
          { k: 'notifications', label: 'Notifications' },
          { k: 'queries', label: `Customer Queries (${queries.filter((q) => q.status === 'open').length})` },
          { k: 'audit', label: 'Audit Logs' },
        ].map((t) => (
          <button
            key={t.k}
            onClick={() => setTab(t.k)}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap ${
              tab === t.k
                ? 'border-brand-600 text-brand-600 dark:text-brand-400'
                : 'border-transparent text-slate-500'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'enterprise' && (
        <div className="card p-6 space-y-4 max-w-3xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Enterprise Name</label>
              <input
                className="input"
                value={ent.name || ''}
                onChange={(e) => setSettings({ ...settings, enterprise: { ...ent, name: e.target.value } })}
              />
            </div>
            <div>
              <label className="label">Tagline</label>
              <input
                className="input"
                value={ent.tagline || ''}
                onChange={(e) => setSettings({ ...settings, enterprise: { ...ent, tagline: e.target.value } })}
              />
            </div>
            <div>
              <label className="label">Phone</label>
              <input
                className="input"
                value={ent.phone || ''}
                onChange={(e) => setSettings({ ...settings, enterprise: { ...ent, phone: e.target.value } })}
              />
            </div>
            <div>
              <label className="label">Support Email</label>
              <input
                className="input"
                value={ent.email || ''}
                onChange={(e) => setSettings({ ...settings, enterprise: { ...ent, email: e.target.value } })}
              />
            </div>
          </div>
          <div>
            <label className="label">Business Address</label>
            <input
              className="input"
              value={ent.address || ''}
              onChange={(e) => setSettings({ ...settings, enterprise: { ...ent, address: e.target.value } })}
            />
          </div>
          <div>
            <label className="label">Receipt Footer Note</label>
            <input
              className="input"
              value={ent.receipt_footer || ''}
              onChange={(e) => setSettings({ ...settings, enterprise: { ...ent, receipt_footer: e.target.value } })}
            />
          </div>
          <div>
            <label className="label">Authorized Signatory Label</label>
            <input
              className="input"
              value={ent.authorized_signatory || ''}
              onChange={(e) => setSettings({ ...settings, enterprise: { ...ent, authorized_signatory: e.target.value } })}
            />
          </div>
          <button disabled={saving} onClick={() => saveSection('enterprise')} className="btn-primary">
            <Save className="w-4 h-4" /> Save Profile
          </button>
        </div>
      )}

      {tab === 'loans' && (
        <div className="card p-6 space-y-4 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Default Interest Method</label>
              <select
                className="input"
                value={loanDef.default_interest_method || 'reducing_balance'}
                onChange={(e) => setSettings({ ...settings, loan_defaults: { ...loanDef, default_interest_method: e.target.value } })}
              >
                <option value="reducing_balance">Reducing Balance (EMI)</option>
                <option value="flat">Flat Interest</option>
                <option value="simple">Simple Interest</option>
                <option value="monthly">Monthly Rate</option>
                <option value="daily">Daily Rate</option>
              </select>
            </div>
            <div>
              <label className="label">Default Interest Rate (%)</label>
              <input
                type="number"
                className="input"
                value={loanDef.default_interest_rate ?? 18}
                onChange={(e) => setSettings({ ...settings, loan_defaults: { ...loanDef, default_interest_rate: Number(e.target.value) } })}
              />
            </div>
            <div>
              <label className="label">Default Processing Fee (%)</label>
              <input
                type="number"
                step="0.1"
                className="input"
                value={loanDef.default_processing_fee_pct ?? 1.5}
                onChange={(e) => setSettings({ ...settings, loan_defaults: { ...loanDef, default_processing_fee_pct: Number(e.target.value) } })}
              />
            </div>
            <div>
              <label className="label">Late Fee Amount (₹)</label>
              <input
                type="number"
                className="input"
                value={loanDef.late_fee_amount ?? 250}
                onChange={(e) => setSettings({ ...settings, loan_defaults: { ...loanDef, late_fee_amount: Number(e.target.value) } })}
              />
            </div>
          </div>
          <button disabled={saving} onClick={() => saveSection('loan_defaults')} className="btn-primary">
            <Save className="w-4 h-4" /> Save Loan Defaults
          </button>
        </div>
      )}

      {tab === 'notifications' && (
        <div className="card p-6 space-y-4 max-w-2xl">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { k: 'in_app_enabled', label: 'In-App' },
              { k: 'sms_enabled', label: 'SMS' },
              { k: 'whatsapp_enabled', label: 'WhatsApp API' },
              { k: 'email_enabled', label: 'Email' },
            ].map((ch) => (
              <label key={ch.k} className="flex items-center gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={!!notif[ch.k]}
                  onChange={(e) =>
                    setSettings({ ...settings, notifications: { ...notif, [ch.k]: e.target.checked } })
                  }
                />
                {ch.label}
              </label>
            ))}
          </div>
          <div>
            <label className="label">Days Before Due Date to Remind</label>
            <input
              type="number"
              className="input w-32"
              value={notif.upcoming_days_before ?? 3}
              onChange={(e) =>
                setSettings({ ...settings, notifications: { ...notif, upcoming_days_before: Number(e.target.value) } })
              }
            />
          </div>
          <button disabled={saving} onClick={() => saveSection('notifications')} className="btn-primary">
            <Save className="w-4 h-4" /> Save Notification Config
          </button>
        </div>
      )}

      {tab === 'queries' && (
        <div className="card divide-y divide-slate-100 dark:divide-slate-800">
          {queries.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-400">No customer queries yet.</p>
          ) : (
            queries.map((q) => (
              <div key={q.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-brand-600" />
                    <h4 className="font-bold text-slate-900 dark:text-white">{q.subject}</h4>
                    <StatusBadge status={q.status} />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {q.customer_name} • {q.loan_ref || 'General'} • {formatDateTime(q.created_at)}
                  </p>
                  <p className="text-sm text-slate-700 dark:text-slate-300 mt-2">{q.message}</p>
                  {q.admin_reply && (
                    <p className="mt-2 p-2.5 rounded-lg bg-brand-50 dark:bg-brand-950/30 text-xs text-brand-800 dark:text-brand-200">
                      <strong>Reply:</strong> {q.admin_reply}
                    </p>
                  )}
                </div>
                <button onClick={() => replyQuery(q)} className="btn-secondary py-1.5 px-3 text-xs shrink-0">
                  {q.admin_reply ? 'Update Reply' : 'Reply'}
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'audit' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Timestamp</th>
                <th className="px-4 py-3 text-left">Actor</th>
                <th className="px-4 py-3 text-left">Action</th>
                <th className="px-4 py-3 text-left">Entity</th>
                <th className="px-4 py-3 text-left">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTime(log.created_at)}
                  </td>
                  <td className="px-4 py-2.5 text-xs font-medium">
                    {log.user_name} <span className="text-slate-400">({log.user_role})</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs font-mono font-semibold text-brand-600">
                    <span className="inline-flex items-center gap-1">
                      <ShieldAlert className="w-3 h-3" /> {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-xs">{log.entity_type} #{log.entity_id}</td>
                  <td className="px-4 py-2.5 text-[11px] font-mono text-slate-500 max-w-xs truncate">
                    {log.details_json || '—'}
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

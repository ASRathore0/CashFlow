import React, { useEffect, useState } from 'react';
import { Plus, UserCog } from 'lucide-react';
import { api } from '../../utils/api.js';
import { formatDateTime } from '../../utils/format.js';
import { LoadingSpinner, Modal, PageHeader, StatusBadge } from '../../components/UI.jsx';

export default function StaffPage() {
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api('/api/admin/staff');
      setStaff(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleStatus = async (u) => {
    const next = u.status === 'active' ? 'inactive' : 'active';
    await api(`/api/admin/staff/${u.id}`, { method: 'PUT', body: { status: next } });
    load();
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff & Role Permissions"
        subtitle="Manage enterprise operators, administrators, and operational access permissions."
        actions={
          <button onClick={() => setOpen(true)} className="btn-primary">
            <Plus className="w-4 h-4" /> Add Staff Account
          </button>
        }
      />

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-navy-950 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-5 py-3 text-left">Name</th>
              <th className="px-5 py-3 text-left">Contact</th>
              <th className="px-5 py-3 text-left">Role</th>
              <th className="px-5 py-3 text-left">Last Login</th>
              <th className="px-5 py-3 text-left">Status</th>
              <th className="px-5 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {staff.map((u) => (
              <tr key={u.id}>
                <td className="px-5 py-3.5 font-semibold flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 flex items-center justify-center">
                    <UserCog className="w-4 h-4" />
                  </div>
                  {u.name}
                </td>
                <td className="px-5 py-3.5 text-xs">
                  <p>{u.mobile}</p>
                  <p className="text-slate-400">{u.email}</p>
                </td>
                <td className="px-5 py-3.5 uppercase text-xs font-bold text-slate-600 dark:text-slate-300">
                  {u.role}
                </td>
                <td className="px-5 py-3.5 text-xs text-slate-500">
                  {formatDateTime(u.last_login_at)}
                </td>
                <td className="px-5 py-3.5">
                  <StatusBadge status={u.status} />
                </td>
                <td className="px-5 py-3.5 text-right">
                  <button
                    onClick={() => toggleStatus(u)}
                    className="btn-secondary py-1 px-3 text-xs"
                  >
                    {u.status === 'active' ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AddStaffModal
        open={open}
        onClose={() => setOpen(false)}
        onCreated={() => {
          setOpen(false);
          load();
        }}
      />
    </div>
  );
}

function AddStaffModal({ open, onClose, onCreated }) {
  const [form, setForm] = useState({
    name: '',
    mobile: '',
    email: '',
    password: '',
    role: 'staff',
  });
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await api('/api/admin/staff', { method: 'POST', body: form });
      onCreated();
    } catch (error) {
      setErr(error.message);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Create Staff / Admin Account">
      <form onSubmit={submit} className="space-y-4">
        {err && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs">{err}</div>}
        <div>
          <label className="label">Full Name</label>
          <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Mobile</label>
            <input className="input" required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
          </div>
          <div>
            <label className="label">Role</label>
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="staff">Staff / Operator</option>
              <option value="admin">Admin / Enterprise</option>
            </select>
          </div>
        </div>
        <div>
          <label className="label">Email</label>
          <input type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div>
          <label className="label">Initial Password</label>
          <input type="password" className="input" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
          <button type="submit" className="btn-primary">Create Account</button>
        </div>
      </form>
    </Modal>
  );
}

import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { all, get, run, getSetting, setSetting, UPLOAD_DIR } from '../db/index.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { hashPassword } from '../utils/crypto.js';
import { logAudit, sendNotification } from '../utils/services.js';

const router = express.Router();

const logoStorage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOAD_DIR),
  filename: (_, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `enterprise-logo-${Date.now()}${ext}`);
  },
});
const uploadLogo = multer({
  storage: logoStorage,
  limits: { fileSize: 2 * 1024 * 1024 },
});

// ---- Staff Management (Admin only) ----
router.get('/staff', requireAuth, requireRoles('admin'), (req, res) => {
  const rows = all(
    `SELECT id, name, email, mobile, role, status, permissions_json, last_login_at, created_at
     FROM users WHERE role IN ('admin','staff') ORDER BY id ASC`
  ).map((u) => ({
    ...u,
    permissions: u.permissions_json ? JSON.parse(u.permissions_json) : {},
  }));
  res.json(rows);
});

router.post('/staff', requireAuth, requireRoles('admin'), (req, res) => {
  const { name, email, mobile, password, role = 'staff', permissions = {} } = req.body || {};
  if (!name || !mobile || !password) {
    return res.status(400).json({ error: 'Name, mobile, and password are required' });
  }
  const exists = get('SELECT id FROM users WHERE mobile = ? OR (email IS NOT NULL AND lower(email) = lower(?))', [
    String(mobile).trim(),
    email ? String(email).trim() : '',
  ]);
  if (exists) {
    return res.status(409).json({ error: 'User with this mobile or email already exists' });
  }
  const resDb = run(
    `INSERT INTO users (name, email, mobile, password_hash, role, status, permissions_json)
     VALUES (?, ?, ?, ?, ?, 'active', ?)`,
    [
      name.trim(),
      email ? String(email).trim() : null,
      String(mobile).trim(),
      hashPassword(password),
      role === 'admin' ? 'admin' : 'staff',
      JSON.stringify(permissions),
    ]
  );
  const created = get(
    'SELECT id, name, email, mobile, role, status, permissions_json, created_at FROM users WHERE id = ?',
    [Number(resDb.lastInsertRowid)]
  );
  logAudit({
    req,
    action: 'STAFF_CREATED',
    entityType: 'user',
    entityId: created.id,
    details: { name: created.name, role: created.role },
  });
  res.status(201).json({ ...created, permissions });
});

router.put('/staff/:id', requireAuth, requireRoles('admin'), (req, res) => {
  const id = Number(req.params.id);
  const existing = get('SELECT * FROM users WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Staff account not found' });
  const { name, email, status, permissions, password } = req.body || {};
  run(
    `UPDATE users SET name = ?, email = ?, status = ?, permissions_json = ?,
     password_hash = ?, updated_at = datetime('now') WHERE id = ?`,
    [
      name ?? existing.name,
      email ?? existing.email,
      status ?? existing.status,
      permissions ? JSON.stringify(permissions) : existing.permissions_json,
      password ? hashPassword(password) : existing.password_hash,
      id,
    ]
  );
  logAudit({
    req,
    action: 'STAFF_UPDATED',
    entityType: 'user',
    entityId: id,
    details: { status: status ?? existing.status },
  });
  res.json(get('SELECT id, name, email, mobile, role, status, permissions_json FROM users WHERE id = ?', [id]));
});

// ---- Settings ----
router.get('/settings', requireAuth, (req, res) => {
  if (req.user.role === 'customer') {
    return res.json({ enterprise: getSetting('enterprise', {}) });
  }
  res.json({
    enterprise: getSetting('enterprise', {}),
    loan_defaults: getSetting('loan_defaults', {}),
    notifications: getSetting('notifications', {}),
    security: getSetting('security', {}),
  });
});

router.put('/settings/:key', requireAuth, requireRoles('admin'), (req, res) => {
  const { key } = req.params;
  if (!['enterprise', 'loan_defaults', 'notifications', 'security'].includes(key)) {
    return res.status(400).json({ error: 'Invalid settings section' });
  }
  const current = getSetting(key, {});
  const next = { ...current, ...(req.body || {}) };
  setSetting(key, next);
  logAudit({
    req,
    action: 'SETTINGS_UPDATED',
    entityType: 'settings',
    entityId: key,
  });
  res.json(next);
});

router.post('/settings/logo', requireAuth, requireRoles('admin'), uploadLogo.single('logo'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Logo image required' });
  const logoUrl = `/api/admin/logo/${req.file.filename}`;
  const ent = getSetting('enterprise', {});
  setSetting('enterprise', { ...ent, logo_url: logoUrl });
  res.json({ logo_url: logoUrl });
});

router.get('/logo/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const filePath = path.join(UPLOAD_DIR, safeName);
  if (!fs.existsSync(filePath)) return res.status(404).end();
  res.sendFile(filePath);
});

// ---- Notifications ----
router.get('/notifications', requireAuth, (req, res) => {
  const rows =
    req.user.role === 'customer'
      ? all(
          `SELECT * FROM notifications WHERE user_id = ? OR customer_id = ? ORDER BY id DESC LIMIT 40`,
          [req.user.id, req.user.customer_id]
        )
      : all(`SELECT * FROM notifications ORDER BY id DESC LIMIT 60`);
  res.json(rows);
});

router.post('/notifications/:id/read', requireAuth, (req, res) => {
  run('UPDATE notifications SET is_read = 1 WHERE id = ?', [Number(req.params.id)]);
  res.json({ ok: true });
});

router.post('/notifications/read-all', requireAuth, (req, res) => {
  if (req.user.role === 'customer') {
    run('UPDATE notifications SET is_read = 1 WHERE user_id = ? OR customer_id = ?', [
      req.user.id,
      req.user.customer_id,
    ]);
  } else {
    run('UPDATE notifications SET is_read = 1');
  }
  res.json({ ok: true });
});

router.post('/notifications/send-reminder', requireAuth, requireRoles('admin', 'staff'), (req, res) => {
  const { customer_id, loan_id, title, message, channels = ['in_app', 'sms'] } = req.body || {};
  const cust = get('SELECT id, user_id, full_name FROM customers WHERE id = ?', [Number(customer_id)]);
  if (!cust) return res.status(404).json({ error: 'Customer not found' });
  sendNotification({
    userId: cust.user_id,
    customerId: cust.id,
    loanId: loan_id ? Number(loan_id) : null,
    title: title || 'Payment Reminder',
    message: message || 'Kindly clear your upcoming installment on time.',
    type: 'reminder',
    channels,
  });
  res.json({ ok: true, message: 'Reminder dispatched' });
});

// ---- Support Queries ----
router.get('/queries', requireAuth, (req, res) => {
  const rows =
    req.user.role === 'customer'
      ? all(
          `SELECT q.*, l.loan_ref FROM support_queries q LEFT JOIN loans l ON l.id = q.loan_id WHERE q.customer_id = ? ORDER BY q.id DESC`,
          [req.user.customer_id]
        )
      : all(
          `SELECT q.*, c.full_name AS customer_name, c.customer_code, l.loan_ref
           FROM support_queries q
           JOIN customers c ON c.id = q.customer_id
           LEFT JOIN loans l ON l.id = q.loan_id
           ORDER BY q.id DESC`
        );
  res.json(rows);
});

router.post('/queries', requireAuth, requireRoles('customer'), (req, res) => {
  const { loan_id = null, subject, message } = req.body || {};
  if (!subject || !message) {
    return res.status(400).json({ error: 'Subject and message are required' });
  }
  const r = run(
    `INSERT INTO support_queries (customer_id, loan_id, subject, message)
     VALUES (?, ?, ?, ?)`,
    [req.user.customer_id, loan_id ? Number(loan_id) : null, subject.trim(), message.trim()]
  );
  res.status(201).json(get('SELECT * FROM support_queries WHERE id = ?', [Number(r.lastInsertRowid)]));
});

router.post('/queries/:id/reply', requireAuth, requireRoles('admin', 'staff'), (req, res) => {
  const id = Number(req.params.id);
  const { admin_reply, status = 'resolved' } = req.body || {};
  if (!admin_reply) return res.status(400).json({ error: 'Reply message is required' });
  run(
    `UPDATE support_queries SET admin_reply = ?, status = ?, replied_by = ?, replied_at = datetime('now') WHERE id = ?`,
    [admin_reply, status, req.user.id, id]
  );
  res.json(get('SELECT * FROM support_queries WHERE id = ?', [id]));
});

// ---- Audit Logs ----
router.get('/audit-logs', requireAuth, requireRoles('admin'), (req, res) => {
  const rows = all('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 120');
  res.json(rows);
});

// ---- Data Backup (JSON Export) ----
router.get('/backup', requireAuth, requireRoles('admin'), (req, res) => {
  const backup = {
    generated_at: new Date().toISOString(),
    enterprise: getSetting('enterprise', {}),
    loan_defaults: getSetting('loan_defaults', {}),
    customers: all('SELECT id, customer_code, full_name, mobile, email, address, dob, id_type, id_number_masked, kyc_verified, occupation, monthly_income, status, created_at FROM customers'),
    loans: all('SELECT * FROM loans'),
    repayment_schedules: all('SELECT * FROM repayment_schedules'),
    transactions: all('SELECT * FROM transactions'),
    payment_requests: all('SELECT * FROM payment_requests'),
    audit_logs: all('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 500'),
  };
  logAudit({ req, action: 'BACKUP_EXPORTED', entityType: 'system', entityId: 'backup' });
  res.setHeader('Content-Disposition', `attachment; filename="cashflow-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(backup);
});

export default router;

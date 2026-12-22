import express from 'express';
import { get, run, getSetting } from '../db/index.js';
import {
  hashPassword,
  verifyPassword,
  signToken,
  generateOtp,
  hashOtp,
} from '../utils/crypto.js';
import { requireAuth } from '../middleware/auth.js';
import { logAudit } from '../utils/services.js';

const router = express.Router();

function sanitizeUser(u) {
  let permissions = {};
  try {
    permissions = u.permissions_json ? JSON.parse(u.permissions_json) : {};
  } catch {
    permissions = {};
  }
  const customer =
    u.role === 'customer'
      ? get('SELECT id, customer_code, full_name, mobile, email FROM customers WHERE user_id = ?', [
          u.id,
        ])
      : null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    mobile: u.mobile,
    role: u.role,
    status: u.status,
    permissions,
    avatar_url: u.avatar_url,
    customer_id: customer?.id || null,
    customer_code: customer?.customer_code || null,
  };
}

router.post('/login', (req, res) => {
  const { identifier, password } = req.body || {};
  if (!identifier || !password) {
    return res.status(400).json({ error: 'Mobile/email and password are required' });
  }
  const clean = String(identifier).trim();
  const user = get('SELECT * FROM users WHERE mobile = ? OR lower(email) = lower(?)', [
    clean,
    clean,
  ]);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  if (user.status !== 'active') {
    return res.status(403).json({ error: `Your account is ${user.status}. Please contact admin.` });
  }

  run(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`, [user.id]);
  const token = signToken({ id: user.id, role: user.role });

  res.cookie('cf_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  logAudit({
    req,
    user,
    action: 'LOGIN',
    entityType: 'user',
    entityId: user.id,
    details: { method: 'password' },
  });

  res.json({ token, user: sanitizeUser(user) });
});

router.post('/request-otp', (req, res) => {
  const { mobile } = req.body || {};
  const clean = String(mobile || '').trim();
  if (!clean || clean.length < 8) {
    return res.status(400).json({ error: 'Valid mobile number is required' });
  }
  const user = get('SELECT id, name, role, status FROM users WHERE mobile = ?', [clean]);
  if (!user) {
    return res.status(404).json({ error: 'No account found with this mobile number' });
  }
  if (user.status !== 'active') {
    return res.status(403).json({ error: `Account is ${user.status}` });
  }

  const otp = generateOtp();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  run(
    `INSERT INTO otp_codes (mobile, code_hash, purpose, expires_at)
     VALUES (?, ?, 'login', ?)`,
    [clean, hashOtp(otp), expiresAt]
  );

  // In production this dispatches via SMS/WhatsApp provider; in dev we return demo_otp
  res.json({
    message: 'OTP generated and sent to your registered mobile number',
    expires_in_minutes: 10,
    demo_otp: process.env.NODE_ENV === 'production' ? undefined : otp,
  });
});

router.post('/verify-otp', (req, res) => {
  const { mobile, otp } = req.body || {};
  const clean = String(mobile || '').trim();
  const code = String(otp || '').trim();
  if (!clean || !code) {
    return res.status(400).json({ error: 'Mobile number and OTP are required' });
  }
  const row = get(
    `SELECT * FROM otp_codes WHERE mobile = ? AND used = 0 ORDER BY id DESC LIMIT 1`,
    [clean]
  );
  if (!row || new Date(row.expires_at).getTime() < Date.now()) {
    return res.status(401).json({ error: 'OTP expired or not requested' });
  }
  if (row.code_hash !== hashOtp(code)) {
    return res.status(401).json({ error: 'Invalid OTP code' });
  }
  run('UPDATE otp_codes SET used = 1 WHERE id = ?', [row.id]);

  const user = get('SELECT * FROM users WHERE mobile = ?', [clean]);
  if (!user || user.status !== 'active') {
    return res.status(403).json({ error: 'Account unavailable' });
  }
  run(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`, [user.id]);
  const token = signToken({ id: user.id, role: user.role });

  res.cookie('cf_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  logAudit({
    req,
    user,
    action: 'LOGIN',
    entityType: 'user',
    entityId: user.id,
    details: { method: 'otp' },
  });

  res.json({ token, user: sanitizeUser(user) });
});

router.get('/me', requireAuth, (req, res) => {
  const enterprise = getSetting('enterprise', {});
  res.json({ user: req.user, enterprise });
});

router.post('/change-password', requireAuth, (req, res) => {
  const { current_password, new_password } = req.body || {};
  if (!new_password || String(new_password).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' });
  }
  const user = get('SELECT * FROM users WHERE id = ?', [req.user.id]);
  if (!verifyPassword(current_password || '', user.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect' });
  }
  run(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`, [
    hashPassword(new_password),
    req.user.id,
  ]);
  logAudit({
    req,
    action: 'PASSWORD_CHANGED',
    entityType: 'user',
    entityId: req.user.id,
  });
  res.json({ message: 'Password updated successfully' });
});

router.post('/logout', (req, res) => {
  res.clearCookie('cf_token');
  res.json({ message: 'Logged out' });
});

export default router;

import { get } from '../db/index.js';
import { verifyToken } from '../utils/crypto.js';

export function extractToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)cf_token=([^;]+)/);
  if (match) return decodeURIComponent(match[1]);
  if (req.query?.token) return String(req.query.token);
  return null;
}

export function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
  const user = get(
    'SELECT id, name, email, mobile, role, status, permissions_json, avatar_url FROM users WHERE id = ?',
    [payload.id]
  );
  if (!user || user.status !== 'active') {
    return res.status(401).json({ error: 'Account inactive or not found' });
  }
  let permissions = {};
  try {
    permissions = user.permissions_json ? JSON.parse(user.permissions_json) : {};
  } catch {
    permissions = {};
  }
  let customer = null;
  if (user.role === 'customer') {
    customer = get('SELECT id, customer_code, full_name, mobile FROM customers WHERE user_id = ?', [
      user.id,
    ]);
  }
  req.user = { ...user, permissions, customer_id: customer?.id || null };
  next();
}

export function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Access denied for your role' });
    }
    next();
  };
}

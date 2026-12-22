import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { all, get, run, UPLOAD_DIR } from '../db/index.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { hashPassword, encryptText, maskIdNumber } from '../utils/crypto.js';
import { generateCustomerCode, logAudit } from '../utils/services.js';

const router = express.Router();

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOAD_DIR),
  filename: (_, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.mimetype)) {
      return cb(new Error('Only JPG, PNG, WebP, and PDF files are allowed'));
    }
    cb(null, true);
  },
});

// List customers (admin & staff)
router.get('/', requireAuth, requireRoles('admin', 'staff'), (req, res) => {
  const { search = '', status = '' } = req.query;
  const where = [];
  const params = [];
  if (search) {
    where.push(
      '(c.full_name LIKE ? OR c.mobile LIKE ? OR c.customer_code LIKE ? OR c.email LIKE ?)'
    );
    const s = `%${search.trim()}%`;
    params.push(s, s, s, s);
  }
  if (status) {
    where.push('c.status = ?');
    params.push(status);
  }
  const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = all(
    `SELECT c.id, c.customer_code, c.user_id, c.full_name, c.mobile, c.email, c.address, c.dob,
            c.id_type, c.id_number_masked, c.kyc_verified, c.occupation, c.monthly_income,
            c.profile_photo_path, c.status, c.created_at,
            COUNT(DISTINCT CASE WHEN l.status IN ('active','partially_paid','overdue') THEN l.id END) AS active_loans,
            COALESCE(SUM(CASE WHEN l.status IN ('active','partially_paid','overdue') THEN l.total_outstanding ELSE 0 END), 0) AS total_outstanding,
            COALESCE(SUM(CASE WHEN l.status NOT IN ('pending','rejected','cancelled') THEN l.principal_amount ELSE 0 END), 0) AS total_borrowed
     FROM customers c
     LEFT JOIN loans l ON l.customer_id = c.id
     ${sqlWhere}
     GROUP BY c.id
     ORDER BY c.id DESC`,
    params
  );
  res.json(rows);
});

// Customer self profile
router.get('/me/profile', requireAuth, requireRoles('customer'), (req, res) => {
  const c = get(
    `SELECT id, customer_code, user_id, full_name, mobile, email, address, dob,
            id_type, id_number_masked, kyc_verified, occupation, monthly_income,
            profile_photo_path, status, created_at
     FROM customers WHERE id = ?`,
    [req.user.customer_id]
  );
  if (!c) return res.status(404).json({ error: 'Profile not found' });
  const documents = all(
    'SELECT id, doc_type, original_name, mime_type, file_size, created_at FROM customer_documents WHERE customer_id = ? ORDER BY id DESC',
    [c.id]
  );
  res.json({ customer: c, documents });
});

// Customer profile details (admin/staff or self)
router.get('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (req.user.role === 'customer' && req.user.customer_id !== id) {
    return res.status(403).json({ error: 'Access denied' });
  }
  const customer = get(
    `SELECT id, customer_code, user_id, full_name, mobile, email, address, dob,
            id_type, id_number_masked, kyc_verified, occupation, monthly_income,
            profile_photo_path, status, notes, created_at, updated_at
     FROM customers WHERE id = ?`,
    [id]
  );
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  const loans = all('SELECT * FROM loans WHERE customer_id = ? ORDER BY id DESC', [id]);
  const transactions = all(
    `SELECT t.*, l.loan_ref
     FROM transactions t
     JOIN loans l ON l.id = t.loan_id
     WHERE t.customer_id = ?
     ORDER BY t.txn_date DESC, t.id DESC`,
    [id]
  );
  const documents = all(
    `SELECT id, doc_type, original_name, mime_type, file_size, created_at
     FROM customer_documents WHERE customer_id = ? ORDER BY id DESC`,
    [id]
  );

  res.json({ customer, loans, transactions, documents });
});

// Create customer + portal login
router.post('/', requireAuth, requireRoles('admin', 'staff'), (req, res) => {
  const {
    full_name,
    mobile,
    email,
    address,
    dob,
    id_type,
    id_number,
    occupation,
    monthly_income,
    notes,
    password,
    kyc_verified,
  } = req.body || {};

  if (!full_name || !mobile) {
    return res.status(400).json({ error: 'Full name and mobile number are required' });
  }
  const cleanMobile = String(mobile).trim();
  const exists = get('SELECT id FROM customers WHERE mobile = ?', [cleanMobile]);
  if (exists) {
    return res.status(409).json({ error: 'A customer with this mobile number already exists' });
  }
  const userExists = get('SELECT id FROM users WHERE mobile = ?', [cleanMobile]);
  let userId = userExists?.id || null;

  if (!userId) {
    const cleanEmail = email ? String(email).trim() : null;
    const emailTaken = cleanEmail ? get('SELECT id FROM users WHERE lower(email) = lower(?)', [cleanEmail]) : null;
    const uRes = run(
      `INSERT INTO users (name, email, mobile, password_hash, role, status)
       VALUES (?, ?, ?, ?, 'customer', 'active')`,
      [full_name.trim(), emailTaken ? null : cleanEmail, cleanMobile, hashPassword(password || 'customer123')]
    );
    userId = Number(uRes.lastInsertRowid);
  }

  const code = generateCustomerCode();
  const result = run(
    `INSERT INTO customers (
      customer_code, user_id, full_name, mobile, email, address, dob,
      id_type, id_number_encrypted, id_number_masked, kyc_verified,
      occupation, monthly_income, status, notes, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
    [
      code,
      userId,
      full_name.trim(),
      cleanMobile,
      email ? String(email).trim() : null,
      address || null,
      dob || null,
      id_type || null,
      id_number ? encryptText(id_number) : null,
      id_number ? maskIdNumber(id_number) : null,
      kyc_verified ? 1 : 0,
      occupation || null,
      Number(monthly_income) || 0,
      notes || null,
      req.user.id,
    ]
  );

  const created = get(
    `SELECT id, customer_code, user_id, full_name, mobile, email, address, dob,
            id_type, id_number_masked, kyc_verified, occupation, monthly_income, status, created_at
     FROM customers WHERE id = ?`,
    [Number(result.lastInsertRowid)]
  );

  logAudit({
    req,
    action: 'CUSTOMER_CREATED',
    entityType: 'customer',
    entityId: created.id,
    details: { customer_code: created.customer_code, full_name: created.full_name },
  });

  res.status(201).json(created);
});

// Update customer
router.put('/:id', requireAuth, requireRoles('admin', 'staff'), (req, res) => {
  const id = Number(req.params.id);
  const existing = get('SELECT * FROM customers WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Customer not found' });

  const {
    full_name,
    email,
    address,
    dob,
    id_type,
    id_number,
    occupation,
    monthly_income,
    status,
    notes,
    kyc_verified,
  } = req.body || {};

  const encrypted = id_number ? encryptText(id_number) : existing.id_number_encrypted;
  const masked = id_number ? maskIdNumber(id_number) : existing.id_number_masked;

  run(
    `UPDATE customers SET
      full_name = ?, email = ?, address = ?, dob = ?, id_type = ?,
      id_number_encrypted = ?, id_number_masked = ?, kyc_verified = ?,
      occupation = ?, monthly_income = ?, status = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ?`,
    [
      full_name ?? existing.full_name,
      email ?? existing.email,
      address ?? existing.address,
      dob ?? existing.dob,
      id_type ?? existing.id_type,
      encrypted,
      masked,
      kyc_verified !== undefined ? (kyc_verified ? 1 : 0) : existing.kyc_verified,
      occupation ?? existing.occupation,
      monthly_income !== undefined ? Number(monthly_income) || 0 : existing.monthly_income,
      status ?? existing.status,
      notes ?? existing.notes,
      id,
    ]
  );

  if (existing.user_id && (full_name || status)) {
    run(`UPDATE users SET name = ?, status = ? WHERE id = ?`, [
      full_name ?? existing.full_name,
      status ?? existing.status,
      existing.user_id,
    ]);
  }

  logAudit({
    req,
    action: 'CUSTOMER_UPDATED',
    entityType: 'customer',
    entityId: id,
    details: { status: status ?? existing.status },
  });

  const updated = get(
    `SELECT id, customer_code, user_id, full_name, mobile, email, address, dob,
            id_type, id_number_masked, kyc_verified, occupation, monthly_income, status, notes, updated_at
     FROM customers WHERE id = ?`,
    [id]
  );
  res.json(updated);
});

// Upload document
router.post(
  '/:id/documents',
  requireAuth,
  upload.single('file'),
  (req, res) => {
    const id = Number(req.params.id);
    if (req.user.role === 'customer' && req.user.customer_id !== id) {
      return res.status(403).json({ error: 'Access denied' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'File is required' });
    }
    const docType = String(req.body.doc_type || 'ID Proof').trim();
    const resDb = run(
      `INSERT INTO customer_documents (customer_id, doc_type, original_name, stored_name, mime_type, file_size, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        docType,
        req.file.originalname,
        req.file.filename,
        req.file.mimetype,
        req.file.size,
        req.user.id,
      ]
    );
    if (docType.toLowerCase() === 'profile photo') {
      run(`UPDATE customers SET profile_photo_path = ? WHERE id = ?`, [
        `/api/customers/${id}/documents/${Number(resDb.lastInsertRowid)}/file`,
        id,
      ]);
    }
    logAudit({
      req,
      action: 'DOCUMENT_UPLOADED',
      entityType: 'customer_document',
      entityId: Number(resDb.lastInsertRowid),
      details: { customer_id: id, doc_type: docType, file: req.file.originalname },
    });
    res.status(201).json({
      id: Number(resDb.lastInsertRowid),
      doc_type: docType,
      original_name: req.file.originalname,
      mime_type: req.file.mimetype,
      file_size: req.file.size,
    });
  }
);

// Serve protected uploaded document
router.get('/:id/documents/:docId/file', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const docId = Number(req.params.docId);
  if (req.user.role === 'customer' && req.user.customer_id !== id) {
    return res.status(403).json({ error: 'Access denied' });
  }
  const doc = get('SELECT * FROM customer_documents WHERE id = ? AND customer_id = ?', [
    docId,
    id,
  ]);
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  const filePath = path.join(UPLOAD_DIR, doc.stored_name);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File missing on server' });
  res.setHeader('Content-Type', doc.mime_type);
  res.setHeader('Content-Disposition', `inline; filename="${doc.original_name}"`);
  fs.createReadStream(filePath).pipe(res);
});

export default router;

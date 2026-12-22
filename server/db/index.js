import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const STORAGE_DIR = path.join(ROOT_DIR, 'storage');
const UPLOAD_DIR = path.join(STORAGE_DIR, 'uploads');

if (!fs.existsSync(STORAGE_DIR)) fs.mkdirSync(STORAGE_DIR, { recursive: true });
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export { STORAGE_DIR, UPLOAD_DIR };

const dbPath = process.env.SQLITE_PATH
  ? path.resolve(ROOT_DIR, process.env.SQLITE_PATH)
  : path.join(STORAGE_DIR, 'cashflow.db');

export const sqlite = new DatabaseSync(dbPath);
sqlite.exec('PRAGMA journal_mode = WAL;');
sqlite.exec('PRAGMA foreign_keys = ON;');

export function initSchema() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      mobile TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN ('admin','staff','customer')),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','blocked')),
      permissions_json TEXT,
      avatar_url TEXT,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mobile TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      purpose TEXT NOT NULL DEFAULT 'login',
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_code TEXT NOT NULL UNIQUE,
      user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      full_name TEXT NOT NULL,
      mobile TEXT NOT NULL UNIQUE,
      email TEXT,
      address TEXT,
      dob TEXT,
      id_type TEXT,
      id_number_encrypted TEXT,
      id_number_masked TEXT,
      kyc_verified INTEGER NOT NULL DEFAULT 0,
      occupation TEXT,
      monthly_income REAL DEFAULT 0,
      profile_photo_path TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','blocked')),
      notes TEXT,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      doc_type TEXT NOT NULL,
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      loan_ref TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      principal_amount REAL NOT NULL,
      interest_rate REAL NOT NULL,
      interest_method TEXT NOT NULL CHECK(interest_method IN ('flat','reducing_balance','simple','monthly','daily')),
      duration_value INTEGER NOT NULL,
      duration_unit TEXT NOT NULL DEFAULT 'months' CHECK(duration_unit IN ('days','weeks','months')),
      repayment_frequency TEXT NOT NULL DEFAULT 'monthly' CHECK(repayment_frequency IN ('daily','weekly','biweekly','monthly','bullet')),
      disbursement_date TEXT NOT NULL,
      maturity_date TEXT,
      processing_fee REAL NOT NULL DEFAULT 0,
      total_interest REAL NOT NULL DEFAULT 0,
      total_payable REAL NOT NULL DEFAULT 0,
      installment_amount REAL NOT NULL DEFAULT 0,
      total_installments INTEGER NOT NULL DEFAULT 1,
      paid_principal REAL NOT NULL DEFAULT 0,
      paid_interest REAL NOT NULL DEFAULT 0,
      paid_fees REAL NOT NULL DEFAULT 0,
      total_paid REAL NOT NULL DEFAULT 0,
      outstanding_principal REAL NOT NULL DEFAULT 0,
      outstanding_interest REAL NOT NULL DEFAULT 0,
      outstanding_fees REAL NOT NULL DEFAULT 0,
      total_outstanding REAL NOT NULL DEFAULT 0,
      additional_charges REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','active','partially_paid','overdue','completed','rejected','cancelled')),
      terms_locked INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      terms_text TEXT,
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_at TEXT,
      closed_at TEXT,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS repayment_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
      installment_no INTEGER NOT NULL,
      due_date TEXT NOT NULL,
      principal_due REAL NOT NULL,
      interest_due REAL NOT NULL,
      fee_due REAL NOT NULL DEFAULT 0,
      total_due REAL NOT NULL,
      paid_amount REAL NOT NULL DEFAULT 0,
      principal_paid REAL NOT NULL DEFAULT 0,
      interest_paid REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','partial','paid','overdue')),
      paid_at TEXT,
      UNIQUE(loan_id, installment_no)
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      txn_code TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      loan_id INTEGER NOT NULL REFERENCES loans(id),
      txn_date TEXT NOT NULL,
      amount REAL NOT NULL,
      principal_component REAL NOT NULL DEFAULT 0,
      interest_component REAL NOT NULL DEFAULT 0,
      fee_component REAL NOT NULL DEFAULT 0,
      txn_type TEXT NOT NULL CHECK(txn_type IN ('disbursement','principal_repayment','interest_payment','partial_repayment','full_settlement','additional_charge','refund_reversal')),
      payment_method TEXT NOT NULL DEFAULT 'cash' CHECK(payment_method IN ('cash','upi','bank_transfer','other')),
      status TEXT NOT NULL DEFAULT 'completed' CHECK(status IN ('completed','pending','reversed')),
      reference_no TEXT,
      idempotency_key TEXT UNIQUE,
      reversal_of_id INTEGER REFERENCES transactions(id),
      is_reversed INTEGER NOT NULL DEFAULT 0,
      recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payment_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      loan_id INTEGER NOT NULL REFERENCES loans(id),
      amount REAL NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'upi' CHECK(payment_method IN ('cash','upi','bank_transfer','other')),
      reference_no TEXT,
      payment_date TEXT NOT NULL,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      review_notes TEXT,
      reviewed_at TEXT,
      linked_txn_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      customer_id INTEGER,
      loan_id INTEGER,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      channel TEXT NOT NULL DEFAULT 'in_app' CHECK(channel IN ('in_app','sms','whatsapp','email')),
      is_read INTEGER NOT NULL DEFAULT 0,
      sent_status TEXT NOT NULL DEFAULT 'delivered',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_queries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      loan_id INTEGER REFERENCES loans(id) ON DELETE SET NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','resolved')),
      admin_reply TEXT,
      replied_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      replied_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      user_name TEXT,
      user_role TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details_json TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_loans_customer ON loans(customer_id);
    CREATE INDEX IF NOT EXISTS idx_loans_status ON loans(status);
    CREATE INDEX IF NOT EXISTS idx_txns_loan ON transactions(loan_id);
    CREATE INDEX IF NOT EXISTS idx_txns_customer ON transactions(customer_id);
    CREATE INDEX IF NOT EXISTS idx_txns_date ON transactions(txn_date);
    CREATE INDEX IF NOT EXISTS idx_sched_due ON repayment_schedules(due_date, status);
    CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read);
  `);
}

export function all(sql, params = []) {
  return sqlite.prepare(sql).all(...params);
}

export function get(sql, params = []) {
  return sqlite.prepare(sql).get(...params) || null;
}

export function run(sql, params = []) {
  return sqlite.prepare(sql).run(...params);
}

export function transaction(fn) {
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    sqlite.exec('COMMIT');
    return result;
  } catch (err) {
    sqlite.exec('ROLLBACK');
    throw err;
  }
}

export function getSetting(key, fallback = null) {
  const row = get('SELECT setting_value FROM settings WHERE setting_key = ?', [key]);
  if (!row) return fallback;
  try {
    return JSON.parse(row.setting_value);
  } catch {
    return row.setting_value;
  }
}

export function setSetting(key, value) {
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  run(
    `INSERT INTO settings (setting_key, setting_value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')`,
    [key, serialized]
  );
}

initSchema();

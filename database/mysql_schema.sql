-- CashFlow Digital Loan & Finance Management System
-- MySQL 8.0+ / MariaDB 10.4+ Compatible Schema

CREATE DATABASE IF NOT EXISTS cashflow_lms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE cashflow_lms;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NULL UNIQUE,
  mobile VARCHAR(20) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role ENUM('admin', 'staff', 'customer') NOT NULL DEFAULT 'customer',
  status ENUM('active', 'inactive', 'blocked') NOT NULL DEFAULT 'active',
  permissions_json TEXT NULL,
  avatar_url TEXT NULL,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS otp_codes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  mobile VARCHAR(20) NOT NULL,
  code_hash VARCHAR(255) NOT NULL,
  purpose VARCHAR(40) NOT NULL DEFAULT 'login',
  expires_at DATETIME NOT NULL,
  used TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS customers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_code VARCHAR(32) NOT NULL UNIQUE,
  user_id INT NULL UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  mobile VARCHAR(20) NOT NULL UNIQUE,
  email VARCHAR(160) NULL,
  address TEXT NULL,
  dob DATE NULL,
  id_type VARCHAR(40) NULL,
  id_number_encrypted TEXT NULL,
  id_number_masked VARCHAR(60) NULL,
  kyc_verified TINYINT(1) NOT NULL DEFAULT 0,
  occupation VARCHAR(100) NULL,
  monthly_income DECIMAL(14,2) DEFAULT 0,
  profile_photo_path TEXT NULL,
  status ENUM('active', 'inactive', 'blocked') NOT NULL DEFAULT 'active',
  notes TEXT NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS customer_documents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  doc_type VARCHAR(60) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  file_size INT NOT NULL,
  uploaded_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS loans (
  id INT AUTO_INCREMENT PRIMARY KEY,
  loan_ref VARCHAR(40) NOT NULL UNIQUE,
  customer_id INT NOT NULL,
  principal_amount DECIMAL(14,2) NOT NULL,
  interest_rate DECIMAL(8,4) NOT NULL,
  interest_method ENUM('flat', 'reducing_balance', 'simple', 'monthly', 'daily') NOT NULL,
  duration_value INT NOT NULL,
  duration_unit ENUM('days', 'weeks', 'months') NOT NULL DEFAULT 'months',
  repayment_frequency ENUM('daily', 'weekly', 'biweekly', 'monthly', 'bullet') NOT NULL DEFAULT 'monthly',
  disbursement_date DATE NOT NULL,
  maturity_date DATE NULL,
  processing_fee DECIMAL(14,2) NOT NULL DEFAULT 0,
  total_interest DECIMAL(14,2) NOT NULL DEFAULT 0,
  total_payable DECIMAL(14,2) NOT NULL DEFAULT 0,
  installment_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  total_installments INT NOT NULL DEFAULT 1,
  paid_principal DECIMAL(14,2) NOT NULL DEFAULT 0,
  paid_interest DECIMAL(14,2) NOT NULL DEFAULT 0,
  paid_fees DECIMAL(14,2) NOT NULL DEFAULT 0,
  total_paid DECIMAL(14,2) NOT NULL DEFAULT 0,
  outstanding_principal DECIMAL(14,2) NOT NULL DEFAULT 0,
  outstanding_interest DECIMAL(14,2) NOT NULL DEFAULT 0,
  outstanding_fees DECIMAL(14,2) NOT NULL DEFAULT 0,
  total_outstanding DECIMAL(14,2) NOT NULL DEFAULT 0,
  additional_charges DECIMAL(14,2) NOT NULL DEFAULT 0,
  status ENUM('pending', 'approved', 'active', 'partially_paid', 'overdue', 'completed', 'rejected', 'cancelled') NOT NULL DEFAULT 'pending',
  terms_locked TINYINT(1) NOT NULL DEFAULT 0,
  notes TEXT NULL,
  terms_text TEXT NULL,
  approved_by INT NULL,
  approved_at DATETIME NULL,
  closed_at DATETIME NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS repayment_schedules (
  id INT AUTO_INCREMENT PRIMARY KEY,
  loan_id INT NOT NULL,
  installment_no INT NOT NULL,
  due_date DATE NOT NULL,
  principal_due DECIMAL(14,2) NOT NULL,
  interest_due DECIMAL(14,2) NOT NULL,
  fee_due DECIMAL(14,2) NOT NULL DEFAULT 0,
  total_due DECIMAL(14,2) NOT NULL,
  paid_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  principal_paid DECIMAL(14,2) NOT NULL DEFAULT 0,
  interest_paid DECIMAL(14,2) NOT NULL DEFAULT 0,
  status ENUM('pending', 'partial', 'paid', 'overdue') NOT NULL DEFAULT 'pending',
  paid_at DATETIME NULL,
  FOREIGN KEY (loan_id) REFERENCES loans(id) ON DELETE CASCADE,
  UNIQUE KEY uq_loan_inst (loan_id, installment_no)
);

CREATE TABLE IF NOT EXISTS transactions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  txn_code VARCHAR(40) NOT NULL UNIQUE,
  customer_id INT NOT NULL,
  loan_id INT NOT NULL,
  txn_date DATETIME NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  principal_component DECIMAL(14,2) NOT NULL DEFAULT 0,
  interest_component DECIMAL(14,2) NOT NULL DEFAULT 0,
  fee_component DECIMAL(14,2) NOT NULL DEFAULT 0,
  txn_type ENUM('disbursement', 'principal_repayment', 'interest_payment', 'partial_repayment', 'full_settlement', 'additional_charge', 'refund_reversal') NOT NULL,
  payment_method ENUM('cash', 'upi', 'bank_transfer', 'other') NOT NULL DEFAULT 'cash',
  status ENUM('completed', 'pending', 'reversed') NOT NULL DEFAULT 'completed',
  reference_no VARCHAR(100) NULL,
  idempotency_key VARCHAR(100) NULL UNIQUE,
  reversal_of_id INT NULL,
  is_reversed TINYINT(1) NOT NULL DEFAULT 0,
  recorded_by INT NULL,
  description TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (loan_id) REFERENCES loans(id),
  FOREIGN KEY (reversal_of_id) REFERENCES transactions(id),
  FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS payment_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  loan_id INT NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  payment_method ENUM('cash', 'upi', 'bank_transfer', 'other') NOT NULL DEFAULT 'upi',
  reference_no VARCHAR(100) NULL,
  payment_date DATE NOT NULL,
  notes TEXT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  reviewed_by INT NULL,
  review_notes TEXT NULL,
  reviewed_at DATETIME NULL,
  linked_txn_id INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (loan_id) REFERENCES loans(id),
  FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (linked_txn_id) REFERENCES transactions(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  customer_id INT NULL,
  loan_id INT NULL,
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  type VARCHAR(40) NOT NULL DEFAULT 'info',
  channel ENUM('in_app', 'sms', 'whatsapp', 'email') NOT NULL DEFAULT 'in_app',
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  sent_status VARCHAR(30) NOT NULL DEFAULT 'delivered',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS support_queries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  loan_id INT NULL,
  subject VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('open', 'in_progress', 'resolved') NOT NULL DEFAULT 'open',
  admin_reply TEXT NULL,
  replied_by INT NULL,
  replied_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (loan_id) REFERENCES loans(id) ON DELETE SET NULL,
  FOREIGN KEY (replied_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS settings (
  setting_key VARCHAR(100) PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  user_name VARCHAR(120) NULL,
  user_role VARCHAR(30) NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  entity_id VARCHAR(60) NULL,
  details_json TEXT NULL,
  ip_address VARCHAR(60) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

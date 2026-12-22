# CashFlow — Digital Loan & Finance Management System

A professional, secure, responsive, mobile-first web application for small financial enterprises to digitize money lending operations, customer records, interest calculations, repayments, immutable financial ledgers, collections, receipts, and reporting.

## Quick Start

```bash
npm install
npm run build
npm start
```

Open **http://localhost:5000** in your browser.

For development with live reload:
```bash
npm run dev
```

## Demo Accounts

| Role | Identifier | Password | Notes |
| --- | --- | --- | --- |
| **Admin / Enterprise** | `admin@cashflow.in` | `admin123` | Full access (customers, loans, approvals, reversals, staff, settings, backups) |
| **Staff / Operator** | `staff@cashflow.in` | `staff123` | Operational access (customers, loans, repayments, collections, reports) |
| **Customer / Client** | `9876543210` | `customer123` | Mobile Portal (also supports **Mobile OTP** login!) |

## Database Options

- **Zero-config default (SQLite via Node's built-in `node:sqlite`)**: Stored in `storage/cashflow.db`, seeded automatically on first launch.
- **MySQL / MariaDB Schema**: Included at [database/mysql_schema.sql](database/mysql_schema.sql) for deployment on XAMPP/Sampp or production MySQL servers.

## Key Features

- **5 Transparent Interest Calculation Methods**: Flat, Reducing Balance (EMI), Simple, Monthly Rate, and Daily Rate with automatic repayment schedule generation.
- **Immutable Financial Ledger**: Transactions cannot be deleted (`DELETE /api/transactions/:id` returns `405`). Corrections use atomic reversal entries (`refund_reversal`) with full audit logging.
- **Clear Principal / Interest / Fee Separation**: Every loan and repayment explicitly tracks Principal, Interest, Fees, Amount Paid, and Outstanding Balance.
- **Role-Based Access Control (RBAC)**: Distinct permissions and interfaces for Admin, Staff, and Customer.
- **Mobile-First Customer Portal**: Fixed mobile bottom navigation bar (`Home`, `My Loans`, `Payments`, `History`, `Profile`), payment confirmation submission, support queries, and downloadable PDF receipts.
- **Document & Report Exports**: PDF Loan Agreements, Disbursement/Repayment Receipts, Loan Closure Certificates, Customer Statements, and 11 financial reports exportable to **PDF, Excel (`.xlsx`), and CSV**.
- **Light & Dark Mode**: Persistent theme toggle across desktop and mobile.

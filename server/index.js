import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';

import { seedIfEmpty } from './db/seed.js';
import { getSetting, setSetting } from './db/index.js';
import { refreshAllOverdueStatuses } from './utils/services.js';
import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import customerRoutes from './routes/customers.js';
import loanRoutes from './routes/loans.js';
import transactionRoutes from './routes/transactions.js';
import collectionRoutes from './routes/collections.js';
import reportRoutes from './routes/reports.js';
import adminRoutes from './routes/admin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');

// Initialize seed data if database is fresh, and refresh overdue statuses
seedIfEmpty();
refreshAllOverdueStatuses();

// Normalize legacy default brand name to "CashFlow"
const ent = getSetting('enterprise', null);
if (ent && ent.name === 'CashFlow FinServe Pvt. Ltd.') {
  setSetting('enterprise', {
    ...ent,
    name: 'CashFlow',
    email: ent.email === 'support@cashflowfinserve.in' ? 'support@cashflow.in' : ent.email,
    authorized_signatory:
      ent.authorized_signatory === 'Authorized Signatory — CashFlow FinServe'
        ? 'Authorized Signatory — CashFlow'
        : ent.authorized_signatory,
  });
}

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', (_, res) => {
  res.json({ status: 'ok', app: 'CashFlow', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/collections', collectionRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/admin', adminRoutes);

// Serve built React SPA if present
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// Global error handler
app.use((err, req, res, next) => {
  void next;
  console.error('Server error:', err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`CashFlow API running on http://localhost:${PORT}`);
});

import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import AppShell from './components/AppShell.jsx';
import { LoadingSpinner } from './components/UI.jsx';
import LoginPage from './pages/LoginPage.jsx';

import DashboardPage from './pages/admin/DashboardPage.jsx';
import CustomersPage from './pages/admin/CustomersPage.jsx';
import CustomerProfilePage from './pages/admin/CustomerProfilePage.jsx';
import LoansPage from './pages/admin/LoansPage.jsx';
import LoanDetailPage from './pages/admin/LoanDetailPage.jsx';
import TransactionsPage from './pages/admin/TransactionsPage.jsx';
import CollectionsPage from './pages/admin/CollectionsPage.jsx';
import ReportsPage from './pages/admin/ReportsPage.jsx';
import StaffPage from './pages/admin/StaffPage.jsx';
import SettingsPage from './pages/admin/SettingsPage.jsx';

import CustomerHomePage from './pages/customer/CustomerHomePage.jsx';
import CustomerLoansPage from './pages/customer/CustomerLoansPage.jsx';
import CustomerPaymentsPage from './pages/customer/CustomerPaymentsPage.jsx';
import CustomerHistoryPage from './pages/customer/CustomerHistoryPage.jsx';
import CustomerPortalProfilePage from './pages/customer/CustomerProfilePage.jsx';

export default function App() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-navy-950">
        <LoadingSpinner label="Starting CashFlow..." />
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const isCustomer = user.role === 'customer';
  const isAdmin = user.role === 'admin';

  return (
    <AppShell>
      {isCustomer ? (
        <Routes>
          <Route path="/" element={<CustomerHomePage />} />
          <Route path="/my-loans" element={<CustomerLoansPage />} />
          <Route path="/loans/:id" element={<LoanDetailPage />} />
          <Route path="/payments" element={<CustomerPaymentsPage />} />
          <Route path="/history" element={<CustomerHistoryPage />} />
          <Route path="/profile" element={<CustomerPortalProfilePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      ) : (
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/customers" element={<CustomersPage />} />
          <Route path="/customers/:id" element={<CustomerProfilePage />} />
          <Route path="/loans" element={<LoansPage />} />
          <Route path="/loans/:id" element={<LoanDetailPage />} />
          <Route path="/transactions" element={<TransactionsPage />} />
          <Route path="/collections" element={<CollectionsPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          {isAdmin && <Route path="/staff" element={<StaffPage />} />}
          {isAdmin && <Route path="/settings" element={<SettingsPage />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
    </AppShell>
  );
}

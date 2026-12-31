import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { Home } from 'lucide-react';
import { AuthProvider, roleHomePath, useAuth } from './auth/AuthContext';
import { ProtectedRoute, RoleRoute } from './auth/ProtectedRoute';
import { Layout } from './components/Layout';
import { ToastProvider } from './components/Toast';
import { Spinner } from './components/ui';
import { LanguageProvider, useLanguage } from './i18n/LanguageContext';
import { LoginPage } from './pages/LoginPage';
import { PosPage } from './pages/PosPage';
import { OrdersPage } from './pages/OrdersPage';
import { KitchenPage } from './pages/KitchenPage';
import { ReservePage } from './pages/ReservePage';
import { ReservationsPage } from './pages/ReservationsPage';
import { AdminHomePage } from './pages/admin/AdminHomePage';
import { CategoriesPage } from './pages/admin/CategoriesPage';
import { MenuItemsPage } from './pages/admin/MenuItemsPage';
import { TablesPage } from './pages/admin/TablesPage';
import { UsersPage } from './pages/admin/UsersPage';

const ReportsPage = lazy(async () => {
  const module = await import('./pages/admin/ReportsPage');
  return { default: module.ReportsPage };
});

function ReportsFallback() {
  const { t } = useLanguage();
  return (
    <div className="card flex items-center justify-center gap-3 py-16 text-slate-500">
      <Spinner className="h-6 w-6 text-brand-600" />
      <span className="text-sm font-semibold">{t('common.loading')}</span>
    </div>
  );
}

function NotFoundPage() {
  const { t } = useLanguage();
  const { status, user } = useAuth();
  const homePath = status === 'authenticated' && user ? roleHomePath(user.role) : '/staff-portal';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-100 px-4 text-center">
      <p className="text-7xl font-black tracking-tight text-brand-500">404</p>
      <h1 className="text-2xl font-extrabold text-slate-900">{t('notFound.title')}</h1>
      <p className="max-w-md text-sm text-slate-500">{t('notFound.message')}</p>
      <Link to={homePath} className="btn-primary mt-2">
        <Home className="h-4 w-4" />
        {t('notFound.back')}
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<Navigate to="/reserve" replace />} />
              <Route path="/staff-portal" element={<LoginPage />} />
              <Route path="/reserve" element={<ReservePage />} />

              <Route
                element={
                  <ProtectedRoute>
                    <Layout />
                  </ProtectedRoute>
                }
              >
                <Route
                  path="/pos"
                  element={
                    <RoleRoute roles={['admin', 'cashier']}>
                      <PosPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/orders"
                  element={
                    <RoleRoute roles={['admin', 'cashier']}>
                      <OrdersPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/kitchen"
                  element={
                    <RoleRoute roles={['admin', 'kitchen']}>
                      <KitchenPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/reservations"
                  element={
                    <RoleRoute roles={['admin', 'cashier']}>
                      <ReservationsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/admin"
                  element={
                    <RoleRoute roles={['admin']}>
                      <AdminHomePage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/admin/categories"
                  element={
                    <RoleRoute roles={['admin']}>
                      <CategoriesPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/admin/menu"
                  element={
                    <RoleRoute roles={['admin']}>
                      <MenuItemsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/admin/tables"
                  element={
                    <RoleRoute roles={['admin']}>
                      <TablesPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/admin/users"
                  element={
                    <RoleRoute roles={['admin']}>
                      <UsersPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/admin/reports"
                  element={
                    <RoleRoute roles={['admin']}>
                      <Suspense fallback={<ReportsFallback />}>
                        <ReportsPage />
                      </Suspense>
                    </RoleRoute>
                  }
                />
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </LanguageProvider>
  );
}

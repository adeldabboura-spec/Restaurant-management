import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth, roleHomePath } from './AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import { FullPageLoader } from '../components/ui';
import type { UserRole } from '../types/api';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <FullPageLoader />;
  }

  if (status !== 'authenticated') {
    return <Navigate to="/staff-portal" replace state={{ from: location.pathname + location.search }} />;
  }

  return <>{children}</>;
}

export function RoleRoute({ roles, children }: { roles: UserRole[]; children: ReactNode }) {
  const { user } = useAuth();
  const { t } = useLanguage();

  if (!user) {
    return <Navigate to="/staff-portal" replace />;
  }

  if (!roles.includes(user.role)) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-rose-200 bg-white px-6 py-16 text-center shadow-sm">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-rose-600">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-extrabold text-slate-900">{t('forbidden.title')}</h1>
        <p className="max-w-md text-sm text-slate-500">{t('forbidden.message')}</p>
        <Link to={roleHomePath(user.role)} className="btn-primary mt-2">
          {t('forbidden.back')}
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}

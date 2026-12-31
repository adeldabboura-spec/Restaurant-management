import { useEffect, useState, type ComponentType } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CalendarCheck,
  ChefHat,
  ClipboardList,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  ShoppingCart,
  Tags,
  UtensilsCrossed,
  Users,
  Utensils,
  X,
  type LucideProps,
} from 'lucide-react';
import { useAuth, roleHomePath } from '../auth/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import type { TranslationKey } from '../i18n/translations';
import type { UserRole } from '../types/api';
import { roleKey } from '../lib/format';

interface NavItem {
  to: string;
  labelKey: TranslationKey;
  icon: ComponentType<LucideProps>;
  roles: UserRole[];
  end?: boolean;
}

const operationsItems: NavItem[] = [
  { to: '/pos', labelKey: 'nav.pos', icon: ShoppingCart, roles: ['admin', 'cashier'] },
  { to: '/orders', labelKey: 'nav.orders', icon: ClipboardList, roles: ['admin', 'cashier'] },
  { to: '/reservations', labelKey: 'nav.reservations', icon: CalendarCheck, roles: ['admin', 'cashier'] },
  { to: '/kitchen', labelKey: 'nav.kitchen', icon: ChefHat, roles: ['admin', 'kitchen'] },
];

const managementItems: NavItem[] = [
  { to: '/admin/reports', labelKey: 'nav.reports', icon: BarChart3, roles: ['admin'] },
  { to: '/admin/categories', labelKey: 'nav.categories', icon: Tags, roles: ['admin'] },
  { to: '/admin/menu', labelKey: 'nav.menu', icon: Utensils, roles: ['admin'] },
  { to: '/admin/tables', labelKey: 'nav.tables', icon: UtensilsCrossed, roles: ['admin'] },
  { to: '/admin/users', labelKey: 'nav.staff', icon: Users, roles: ['admin'] },
];

const routeTitleKeys: Record<string, TranslationKey> = {
  '/pos': 'nav.pos',
  '/orders': 'nav.orders',
  '/reservations': 'nav.reservations',
  '/kitchen': 'nav.kitchen',
  '/admin': 'nav.dashboard',
  '/admin/reports': 'nav.reports',
  '/admin/categories': 'nav.categories',
  '/admin/menu': 'nav.menu',
  '/admin/tables': 'nav.tables',
  '/admin/users': 'nav.staff',
};

function NavItemLink({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  const { t } = useLanguage();
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
          isActive
            ? 'bg-brand-500 text-white shadow-lg shadow-brand-950/30'
            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
        }`
      }
    >
      <Icon className="h-5 w-5 shrink-0" />
      <span>{t(item.labelKey)}</span>
    </NavLink>
  );
}

export function Layout() {
  const { user, logout } = useAuth();
  const { t, lang, toggleLang, dir } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  if (!user) return null;

  const ops = operationsItems.filter((item) => item.roles.includes(user.role));
  const management = managementItems.filter((item) => item.roles.includes(user.role));
  const pageTitleKey = routeTitleKeys[location.pathname] ?? 'common.appName';
  const closedTransform = dir === 'rtl' ? 'translate-x-full' : '-translate-x-full';

  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      navigate('/staff-portal', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-100 text-slate-900">
      {sidebarOpen ? (
        <button
          type="button"
          aria-label={t('nav.closeMenu')}
          onClick={() => setSidebarOpen(false)}
          className="no-print fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
        />
      ) : null}

      <aside
        className={`no-print fixed inset-y-0 start-0 z-40 flex w-64 flex-col bg-slate-900 text-slate-200 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : closedTransform
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500 text-white shadow-lg shadow-brand-900/40">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-extrabold text-white">{t('common.appName')}</p>
              <p className="text-[11px] font-semibold text-brand-300">{t('common.appShort')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            aria-label={t('nav.closeMenu')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {user.role === 'admin' ? (
            <NavItemLink
              item={{ to: '/admin', labelKey: 'nav.dashboard', icon: LayoutDashboard, roles: ['admin'], end: true }}
              onNavigate={() => setSidebarOpen(false)}
            />
          ) : null}

          {ops.length > 0 ? (
            <div>
              <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {t('nav.operations')}
              </p>
              <div className="space-y-1">
                {ops.map((item) => (
                  <NavItemLink key={item.to} item={item} onNavigate={() => setSidebarOpen(false)} />
                ))}
              </div>
            </div>
          ) : null}

          {management.length > 0 ? (
            <div>
              <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {t('nav.management')}
              </p>
              <div className="space-y-1">
                {management.map((item) => (
                  <NavItemLink key={item.to} item={item} onNavigate={() => setSidebarOpen(false)} />
                ))}
              </div>
            </div>
          ) : null}
        </nav>

        <div className="border-t border-slate-800 px-4 py-3 text-xs text-slate-400">
          <p className="font-semibold text-slate-300">{t(roleKey(user.role))}</p>
          <p className="truncate">{user.email}</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-3 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl p-2 text-slate-600 transition hover:bg-slate-100 lg:hidden"
              aria-label={t('nav.openMenu')}
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-base font-extrabold text-slate-900 sm:text-lg">
              {t(pageTitleKey)}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
              title={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
            >
              <Languages className="h-4 w-4" />
              <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
            </button>

            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-extrabold text-white">
                {initials || 'U'}
              </div>
              <div className="hidden leading-tight md:block">
                <p className="max-w-[140px] truncate text-xs font-bold text-slate-800">{user.name}</p>
                <p className="text-[11px] font-semibold text-brand-600">{t(roleKey(user.role))}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
              title={t('common.logout')}
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">{t('common.logout')}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export { roleHomePath };

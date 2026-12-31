import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  CalendarCheck,
  CheckCircle2,
  CircleDollarSign,
  ClipboardList,
  Clock,
  LayoutGrid,
  RefreshCw,
  Tags,
  Users,
  Utensils,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useApiError } from '../../hooks/useApiError';
import { useLanguage } from '../../i18n/LanguageContext';
import { money, ORDER_STATUSES } from '../../lib/format';
import type {
  Category,
  LaravelCollection,
  LaravelResource,
  MenuItem,
  ReportSummary,
  RestaurantTable,
  User,
} from '../../types/api';
import { ErrorBanner, PageHeader, Spinner } from '../../components/ui';
import { OrderStatusBadge } from '../../components/Badges';

interface DashboardData {
  summary: ReportSummary;
  menuItems: MenuItem[];
  tables: RestaurantTable[];
  categories: Category[];
  users: User[];
}

interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  icon: ReactNode;
  iconClass: string;
}

function StatCard({ label, value, hint, icon, iconClass }: StatCardProps) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${iconClass}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold text-slate-500">{label}</p>
        <p className="text-xl font-extrabold text-slate-900">{value}</p>
        {hint ? <p className="truncate text-[11px] text-slate-400">{hint}</p> : null}
      </div>
    </div>
  );
}

export function AdminHomePage() {
  const { t } = useLanguage();
  const apiError = useApiError();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summaryRes, itemsRes, tablesRes, categoriesRes, usersRes] = await Promise.all([
        api.get<LaravelResource<ReportSummary>>('/reports/summary'),
        api.get<LaravelCollection<MenuItem>>('/menu-items'),
        api.get<LaravelCollection<RestaurantTable>>('/tables'),
        api.get<LaravelCollection<Category>>('/categories'),
        api.get<LaravelCollection<User>>('/users'),
      ]);
      setData({
        summary: summaryRes.data.data,
        menuItems: itemsRes.data.data,
        tables: tablesRes.data.data,
        categories: categoriesRes.data.data,
        users: usersRes.data.data,
      });
    } catch (caught) {
      setError(apiError(caught, 'errors.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [apiError]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const totalOrders = data
    ? Object.values(data.summary.orders_count_by_status).reduce((sum, count) => sum + count, 0)
    : 0;
  const activeOrders = data
    ? (data.summary.orders_count_by_status.pending ?? 0) +
      (data.summary.orders_count_by_status.preparing ?? 0) +
      (data.summary.orders_count_by_status.ready ?? 0)
    : 0;
  const completedOrders = data?.summary.orders_count_by_status.completed ?? 0;
  const unavailableItems = data ? data.menuItems.filter((item) => !item.is_available).length : 0;
  const availableTables = data ? data.tables.filter((table) => table.status === 'available').length : 0;

  const quickLinks = [
    { to: '/admin/reports', labelKey: 'dashboard.openReports' as const, icon: BarChart3, color: 'bg-violet-50 text-violet-600' },
    { to: '/admin/categories', labelKey: 'dashboard.manageCategories' as const, icon: Tags, color: 'bg-amber-50 text-amber-600' },
    { to: '/admin/menu', labelKey: 'dashboard.manageMenu' as const, icon: Utensils, color: 'bg-brand-50 text-brand-600' },
    { to: '/admin/tables', labelKey: 'dashboard.manageTables' as const, icon: UtensilsCrossed, color: 'bg-emerald-50 text-emerald-600' },
    { to: '/reservations', labelKey: 'dashboard.manageReservations' as const, icon: CalendarCheck, color: 'bg-teal-50 text-teal-600' },
    { to: '/admin/users', labelKey: 'dashboard.manageStaff' as const, icon: Users, color: 'bg-sky-50 text-sky-600' },
  ];

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHeader
        title={t('dashboard.title')}
        subtitle={t('dashboard.subtitle')}
        actions={
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void fetchData()}
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </button>
        }
      />

      {error ? (
        <>
          <ErrorBanner message={error} />
          <button type="button" className="btn-secondary" onClick={() => void fetchData()}>
            {t('common.retry')}
          </button>
        </>
      ) : loading || !data ? (
        <div className="card flex items-center justify-center gap-3 py-16 text-slate-500">
          <Spinner className="h-6 w-6 text-brand-600" />
          <span className="text-sm font-semibold">{t('common.loading')}</span>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label={t('dashboard.totalSales')}
              value={`${money(data.summary.total_sales)} ${t('common.currency')}`}
              icon={<CircleDollarSign className="h-5 w-5" />}
              iconClass="bg-emerald-50 text-emerald-600"
            />
            <StatCard
              label={t('dashboard.totalOrders')}
              value={String(totalOrders)}
              icon={<ClipboardList className="h-5 w-5" />}
              iconClass="bg-brand-50 text-brand-600"
            />
            <StatCard
              label={t('dashboard.activeOrders')}
              value={String(activeOrders)}
              icon={<Clock className="h-5 w-5" />}
              iconClass="bg-sky-50 text-sky-600"
            />
            <StatCard
              label={t('dashboard.completedOrders')}
              value={String(completedOrders)}
              icon={<CheckCircle2 className="h-5 w-5" />}
              iconClass="bg-violet-50 text-violet-600"
            />
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label={t('dashboard.menuItems')}
              value={String(data.menuItems.length)}
              hint={`${t('dashboard.unavailableItems')}: ${unavailableItems}`}
              icon={<Utensils className="h-5 w-5" />}
              iconClass="bg-amber-50 text-amber-600"
            />
            <StatCard
              label={t('dashboard.tables')}
              value={String(data.tables.length)}
              hint={`${t('dashboard.availableTables')}: ${availableTables}`}
              icon={<UtensilsCrossed className="h-5 w-5" />}
              iconClass="bg-teal-50 text-teal-600"
            />
            <StatCard
              label={t('dashboard.categories')}
              value={String(data.categories.length)}
              icon={<Tags className="h-5 w-5" />}
              iconClass="bg-rose-50 text-rose-600"
            />
            <StatCard
              label={t('dashboard.staff')}
              value={String(data.users.length)}
              icon={<Users className="h-5 w-5" />}
              iconClass="bg-indigo-50 text-indigo-600"
            />
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <section className="card p-5">
              <h2 className="text-base font-extrabold text-slate-900">
                {t('dashboard.ordersByStatus')}
              </h2>
              <div className="mt-4 space-y-3">
                {ORDER_STATUSES.map((status) => {
                  const count = data.summary.orders_count_by_status[status] ?? 0;
                  const percent = totalOrders > 0 ? Math.round((count / totalOrders) * 100) : 0;
                  return (
                    <div key={status}>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <OrderStatusBadge status={status} />
                        <span className="text-sm font-extrabold text-slate-800">
                          {count}
                          <span className="ms-1 text-[11px] font-semibold text-slate-400">
                            ({percent}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-brand-500 transition-all"
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="card p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {t('dashboard.quickLinks')}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">{t('dashboard.quickLinksHint')}</p>
                </div>
                <LayoutGrid className="h-5 w-5 text-slate-300" />
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {quickLinks.map((link) => {
                  const Icon = link.icon;
                  return (
                    <Link
                      key={link.to}
                      to={link.to}
                      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-bold text-slate-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800"
                    >
                      <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${link.color}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      {t(link.labelKey)}
                    </Link>
                  );
                })}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

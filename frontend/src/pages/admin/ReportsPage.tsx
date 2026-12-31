import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  CheckCircle2,
  CircleDollarSign,
  Clock,
  ClipboardList,
  PieChart as PieChartIcon,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useApiError } from '../../hooks/useApiError';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  ORDER_STATUSES,
  ORDER_TYPES,
  formatTime,
  money,
  orderTypeKey,
  toNumber,
} from '../../lib/format';
import type { LaravelResource, ReportSummary } from '../../types/api';
import { ErrorBanner, PageHeader, Spinner } from '../../components/ui';
import { OrderStatusBadge } from '../../components/Badges';

const TYPE_COLORS = ['#f97316', '#6366f1', '#14b8a6'];

export function ReportsPage() {
  const { t, lang } = useLanguage();
  const apiError = useApiError();

  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<LaravelResource<ReportSummary>>('/reports/summary');
      setSummary(response.data.data);
      setLastUpdated(new Date());
    } catch (caught) {
      setError(apiError(caught, 'reports.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [apiError]);

  useEffect(() => {
    void fetchSummary();
  }, [fetchSummary]);

  const totalOrders = useMemo(() => {
    if (!summary) return 0;
    return Object.values(summary.orders_count_by_status).reduce((sum, count) => sum + count, 0);
  }, [summary]);

  const activeOrders = useMemo(() => {
    if (!summary) return 0;
    return (
      (summary.orders_count_by_status.pending ?? 0) +
      (summary.orders_count_by_status.preparing ?? 0) +
      (summary.orders_count_by_status.ready ?? 0)
    );
  }, [summary]);

  const completedOrders = summary?.orders_count_by_status.completed ?? 0;

  const typeData = useMemo(() => {
    if (!summary) return [];
    return ORDER_TYPES.map((type) => ({
      key: type,
      name: t(orderTypeKey(type)),
      value: summary.orders_by_type[type] ?? 0,
    }));
  }, [summary, t]);

  const typeTotalOrders = useMemo(
    () => typeData.reduce((sum, entry) => sum + entry.value, 0),
    [typeData],
  );

  const topItemsData = useMemo(() => {
    if (!summary) return [];
    return summary.top_selling_items.map((item) => ({
      name: item.name,
      quantity: item.quantity_sold,
      revenue: toNumber(item.revenue),
    }));
  }, [summary]);

  const statCards = [
    {
      label: t('reports.totalSales'),
      hint: t('reports.totalSalesHint'),
      value: `${money(summary?.total_sales ?? 0)} ${t('common.currency')}`,
      icon: <CircleDollarSign className="h-5 w-5" />,
      iconClass: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: t('reports.totalOrders'),
      hint: `${t('reports.ordersWord')}`,
      value: String(totalOrders),
      icon: <ClipboardList className="h-5 w-5" />,
      iconClass: 'bg-brand-50 text-brand-600',
    },
    {
      label: t('reports.completed'),
      hint: t('reports.totalSalesHint'),
      value: String(completedOrders),
      icon: <CheckCircle2 className="h-5 w-5" />,
      iconClass: 'bg-violet-50 text-violet-600',
    },
    {
      label: t('reports.active'),
      hint: `${t('status.pending')} · ${t('status.preparing')} · ${t('status.ready')}`,
      value: String(activeOrders),
      icon: <Clock className="h-5 w-5" />,
      iconClass: 'bg-sky-50 text-sky-600',
    },
  ];

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHeader
        title={t('reports.title')}
        subtitle={t('reports.subtitle')}
        actions={
          <>
            {lastUpdated ? (
              <span className="text-xs font-semibold text-slate-400">
                {t('reports.lastUpdated')}: {formatTime(lastUpdated.toISOString(), lang)}
              </span>
            ) : null}
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void fetchSummary()}
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              {t('reports.refresh')}
            </button>
          </>
        }
      />

      {error ? (
        <>
          <ErrorBanner message={error} />
          <button type="button" className="btn-secondary" onClick={() => void fetchSummary()}>
            {t('common.retry')}
          </button>
        </>
      ) : loading || !summary ? (
        <div className="card flex items-center justify-center gap-3 py-16 text-slate-500">
          <Spinner className="h-6 w-6 text-brand-600" />
          <span className="text-sm font-semibold">{t('common.loading')}</span>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {statCards.map((card) => (
              <div key={card.label} className="card flex items-center gap-3 p-4">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${card.iconClass}`}
                >
                  {card.icon}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-500">{card.label}</p>
                  <p className="truncate text-xl font-extrabold text-slate-900">{card.value}</p>
                  <p className="truncate text-[11px] text-slate-400">{card.hint}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <section className="card p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {t('reports.topSelling')}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">{t('reports.topSellingHint')}</p>
                </div>
                <BarChart3 className="h-5 w-5 shrink-0 text-slate-300" />
              </div>

              {topItemsData.length === 0 ? (
                <div className="flex h-72 flex-col items-center justify-center gap-2 text-slate-400">
                  <BarChart3 className="h-9 w-9 text-slate-300" />
                  <p className="text-sm font-semibold">{t('reports.noTopItems')}</p>
                </div>
              ) : (
                <div dir="ltr" className="mt-4 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={topItemsData}
                      layout="vertical"
                      margin={{ top: 4, right: 28, left: 8, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#64748b' }}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={110}
                        tick={{ fontSize: 11, fill: '#334155' }}
                      />
                      <Tooltip
                        formatter={(value, name) => {
                          if (name === 'revenue') {
                            return [`${money(Number(value ?? 0))} ${t('common.currency')}`, t('reports.revenue')];
                          }
                          return [String(value ?? 0), t('reports.quantitySold')];
                        }}
                        contentStyle={{
                          borderRadius: 12,
                          borderColor: '#e2e8f0',
                          fontSize: 12,
                          direction: lang === 'ar' ? 'rtl' : 'ltr',
                        }}
                      />
                      <Bar
                        dataKey="quantity"
                        name="quantity"
                        fill="#f97316"
                        radius={[0, 6, 6, 0]}
                        barSize={22}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="card p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">{t('reports.byType')}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">{t('reports.byTypeHint')}</p>
                </div>
                <PieChartIcon className="h-5 w-5 shrink-0 text-slate-300" />
              </div>

              {typeTotalOrders === 0 ? (
                <div className="flex h-72 flex-col items-center justify-center gap-2 text-slate-400">
                  <PieChartIcon className="h-9 w-9 text-slate-300" />
                  <p className="text-sm font-semibold">{t('reports.noTypeData')}</p>
                </div>
              ) : (
                <>
                  <div dir="ltr" className="mt-2 h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={typeData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={86}
                          paddingAngle={3}
                        >
                          {typeData.map((entry, index) => (
                            <Cell key={entry.key} fill={TYPE_COLORS[index % TYPE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(value) => [String(value ?? 0), t('reports.ordersWord')]}
                          contentStyle={{
                            borderRadius: 12,
                            borderColor: '#e2e8f0',
                            fontSize: 12,
                            direction: lang === 'ar' ? 'rtl' : 'ltr',
                          }}
                        />
                        <Legend
                          verticalAlign="bottom"
                          iconType="circle"
                          wrapperStyle={{ fontSize: 12, direction: lang === 'ar' ? 'rtl' : 'ltr' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    {typeData.map((entry, index) => {
                      const percent =
                        typeTotalOrders > 0 ? Math.round((entry.value / typeTotalOrders) * 100) : 0;
                      return (
                        <div
                          key={entry.key}
                          className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                        >
                          <span className="flex items-center gap-1.5 font-bold text-slate-700">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: TYPE_COLORS[index % TYPE_COLORS.length] }}
                            />
                            {entry.name}
                          </span>
                          <span className="font-extrabold text-slate-900">
                            {entry.value}
                            <span className="ms-1 text-[10px] font-semibold text-slate-400">
                              ({percent}%)
                            </span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          </div>

          <section className="card mt-5 p-5">
            <h2 className="text-base font-extrabold text-slate-900">{t('reports.byStatus')}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{t('reports.byStatusHint')}</p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              {ORDER_STATUSES.map((status) => {
                const count = summary.orders_count_by_status[status] ?? 0;
                const percent = totalOrders > 0 ? Math.round((count / totalOrders) * 100) : 0;
                return (
                  <div key={status} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <OrderStatusBadge status={status} />
                      <span className="text-xl font-extrabold text-slate-900">{count}</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-brand-500"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] font-semibold text-slate-400">
                      {percent}% {t('common.of')} {totalOrders} {t('reports.ordersWord')}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

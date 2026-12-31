import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChefHat,
  Clock,
  Pause,
  Play,
  RefreshCw,
  StickyNote,
  Users,
  WifiOff,
} from 'lucide-react';
import { api } from '../lib/api';
import { useApiError } from '../hooks/useApiError';
import { useLanguage } from '../i18n/LanguageContext';
import { useToast } from '../components/Toast';
import { formatDuration, formatTime, money, orderTypeKey } from '../lib/format';
import { STORAGE_KEYS } from '../lib/storage';
import type { LaravelCollection, LaravelResource, Order, OrderStatus } from '../types/api';
import { EmptyState, ErrorBanner, PageHeader, Spinner } from '../components/ui';
import { OrderStatusBadge } from '../components/Badges';

const POLL_INTERVAL_MS = 7000;

function readAutoRefresh(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.kdsAuto) !== '0';
  } catch {
    return true;
  }
}

export function KitchenPage() {
  const { t, lang } = useLanguage();
  const apiError = useApiError();
  const { showToast } = useToast();
  const apiErrorRef = useRef(apiError);
  const showToastRef = useRef(showToast);
  apiErrorRef.current = apiError;
  showToastRef.current = showToast;

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connectionIssue, setConnectionIssue] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(readAutoRefresh);
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const inFlightRef = useRef(false);

  const fetchOrders = useCallback(async (mode: 'initial' | 'manual' | 'poll') => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (mode === 'initial') setLoading(true);
    if (mode === 'manual') setRefreshing(true);
    try {
      const response = await api.get<LaravelCollection<Order>>('/kitchen/orders');
      setOrders(response.data.data);
      setLastUpdated(new Date());
      setConnectionIssue(false);
      setLoadError(null);
    } catch (error) {
      if (mode === 'initial') {
        setLoadError(apiErrorRef.current(error, 'errors.loadFailed'));
      } else {
        setConnectionIssue(true);
        if (mode === 'manual') {
          showToastRef.current(apiErrorRef.current(error, 'errors.loadFailed'), 'error');
        }
      }
    } finally {
      inFlightRef.current = false;
      if (mode === 'initial') setLoading(false);
      if (mode === 'manual') setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchOrders('initial');
  }, [fetchOrders]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchOrders('poll');
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [autoRefresh, fetchOrders]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const toggleAutoRefresh = () => {
    setAutoRefresh((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(STORAGE_KEYS.kdsAuto, next ? '1' : '0');
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  };

  const counts = useMemo(() => {
    let pending = 0;
    let preparing = 0;
    for (const order of orders) {
      if (order.status === 'pending') pending += 1;
      if (order.status === 'preparing') preparing += 1;
    }
    return { pending, preparing };
  }, [orders]);

  const handleAdvance = async (order: Order, target: OrderStatus) => {
    if (updatingOrderId !== null) return;
    setUpdatingOrderId(order.id);
    try {
      await api.patch<LaravelResource<Order>>(`/kitchen/orders/${order.id}/status`, {
        status: target,
      });
      setOrders((current) => current.filter((item) => item.id !== order.id));
      showToast(t('kitchen.statusUpdated'), 'success');
      void fetchOrders('poll');
    } catch (error) {
      showToast(apiError(error, 'kitchen.statusUpdateFailed'), 'error');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const elapsedSeconds = (createdAt: string | null): number => {
    if (!createdAt) return 0;
    const created = new Date(createdAt).getTime();
    if (Number.isNaN(created)) return 0;
    return Math.max(0, Math.floor((now - created) / 1000));
  };

  return (
    <div className="mx-auto max-w-[1700px]">
      <PageHeader
        title={t('kitchen.title')}
        subtitle={t('kitchen.subtitle')}
        actions={
          <>
            <button
              type="button"
              onClick={toggleAutoRefresh}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                autoRefresh
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
              }`}
              aria-pressed={autoRefresh}
            >
              {autoRefresh ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {autoRefresh ? t('kitchen.autoOn') : t('kitchen.autoOff')}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void fetchOrders('manual')}
              disabled={refreshing || loading}
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              {t('kitchen.refreshNow')}
            </button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs shadow-sm">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 font-bold text-amber-800">
          <span className="h-2 w-2 rounded-full bg-amber-500" />
          {t('status.pending')}: {counts.pending}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 font-bold text-sky-800">
          <span className="h-2 w-2 rounded-full bg-sky-500" />
          {t('status.preparing')}: {counts.preparing}
        </span>
        <span className="ms-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500">
          <span>
            {t('kitchen.lastUpdated')}:{' '}
            <span className="font-bold text-slate-700">
              {lastUpdated ? formatTime(lastUpdated.toISOString(), lang) : '—'}
            </span>
          </span>
          <span className="hidden sm:inline">·</span>
          <span className="hidden sm:inline">{t('kitchen.pollingHint')}</span>
        </span>
      </div>

      {connectionIssue ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800">
          <WifiOff className="h-4 w-4 shrink-0" />
          {t('kitchen.connectionIssue')}
        </div>
      ) : null}

      {loadError ? (
        <>
          <ErrorBanner message={loadError} />
          <button type="button" className="btn-secondary" onClick={() => void fetchOrders('initial')}>
            {t('common.retry')}
          </button>
        </>
      ) : loading ? (
        <div className="card flex items-center justify-center gap-3 py-16 text-slate-500">
          <Spinner className="h-6 w-6 text-brand-600" />
          <span className="text-sm font-semibold">{t('common.loading')}</span>
        </div>
      ) : orders.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<ChefHat className="h-7 w-7" />}
            title={t('kitchen.noOrders')}
            hint={t('kitchen.noOrdersHint')}
          />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {orders.map((order) => {
            const elapsed = elapsedSeconds(order.created_at);
            const overdue = elapsed >= 12 * 60;
            const soon = !overdue && elapsed >= 7 * 60;
            const items = order.order_items ?? [];
            const totalQty = items.reduce((sum, item) => sum + item.quantity, 0);
            const isUpdating = updatingOrderId === order.id;
            const borderClass = overdue
              ? 'border-rose-400'
              : soon
                ? 'border-amber-300'
                : order.status === 'preparing'
                  ? 'border-sky-300'
                  : 'border-amber-200';

            return (
              <article
                key={order.id}
                className={`flex flex-col overflow-hidden rounded-2xl border-2 bg-white shadow-sm ${borderClass}`}
              >
                <div
                  className={`flex items-start justify-between gap-2 px-4 py-3 ${
                    overdue
                      ? 'bg-rose-50'
                      : order.status === 'preparing'
                        ? 'bg-sky-50'
                        : 'bg-amber-50'
                  }`}
                >
                  <div>
                    <p className="text-lg font-extrabold text-slate-900">
                      {t('kitchen.orderLabel', { id: order.id })}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3" />
                        {order.order_type === 'dine_in' && order.table
                          ? t('kitchen.dineInTable', { table: order.table.table_number })
                          : t(orderTypeKey(order.order_type))}
                      </span>
                      <span>·</span>
                      <span>{t('kitchen.itemsCount', { count: totalQty })}</span>
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <div
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-extrabold tabular-nums ${
                        overdue
                          ? 'bg-rose-600 text-white'
                          : soon
                            ? 'bg-amber-500 text-white'
                            : 'bg-white text-slate-800 shadow-sm'
                      }`}
                      title={t('kitchen.orderAge')}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      {formatDuration(elapsed)}
                    </div>
                    <div className="flex flex-wrap justify-end gap-1">
                      <OrderStatusBadge status={order.status} />
                      {overdue ? (
                        <span className="badge bg-rose-100 text-rose-800">{t('kitchen.overdue')}</span>
                      ) : soon ? (
                        <span className="badge bg-amber-100 text-amber-800">
                          {t('kitchen.elapsedSoon')}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex-1 space-y-2 px-4 py-3">
                  <ul className="space-y-2">
                    {items.map((item) => (
                      <li key={item.id} className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                        <div className="flex items-start gap-2.5">
                          <span className="flex h-7 min-w-[1.75rem] shrink-0 items-center justify-center rounded-lg bg-slate-900 px-1.5 text-xs font-extrabold text-white">
                            ×{item.quantity}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold leading-5 text-slate-900">
                              {item.menu_item?.name ?? `#${item.menu_item_id}`}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {money(item.unit_price)} {t('common.currency')}
                            </p>
                          </div>
                        </div>
                        {item.notes ? (
                          <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-100 px-2.5 py-1.5 text-xs font-extrabold leading-5 text-amber-900">
                            <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>
                              {t('kitchen.itemNote')}: {item.notes}
                            </span>
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>

                  {order.notes ? (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold leading-5 text-rose-900">
                      <p className="mb-0.5 text-[10px] font-extrabold uppercase tracking-wide text-rose-600">
                        {t('kitchen.orderNotes')}
                      </p>
                      {order.notes}
                    </div>
                  ) : null}
                </div>

                <div className="border-t border-slate-100 px-4 py-3">
                  {order.status === 'pending' ? (
                    <button
                      type="button"
                      className="btn-primary w-full py-2.5"
                      onClick={() => void handleAdvance(order, 'preparing')}
                      disabled={isUpdating}
                    >
                      {isUpdating ? <Spinner className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                      {t('kitchen.startPreparing')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-success w-full py-2.5"
                      onClick={() => void handleAdvance(order, 'ready')}
                      disabled={isUpdating}
                    >
                      {isUpdating ? <Spinner className="h-4 w-4" /> : <ChefHat className="h-4 w-4" />}
                      {t('kitchen.markReady')}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

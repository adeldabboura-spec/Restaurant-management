import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  ClipboardList,
  Eye,
  Play,
  Printer,
  RefreshCw,
  UserRound,
  UtensilsCrossed,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { useApiError } from '../hooks/useApiError';
import { useLanguage } from '../i18n/LanguageContext';
import { useToast } from '../components/Toast';
import {
  ORDER_STATUSES,
  ORDER_TYPES,
  allowedOrderTransitions,
  formatDateTime,
  isActiveOrderStatus,
  money,
  orderStatusKey,
  orderTypeKey,
} from '../lib/format';
import type {
  LaravelCollection,
  LaravelResource,
  Order,
  OrderStatus,
  OrderType,
} from '../types/api';
import { EmptyState, ErrorBanner, PageHeader, Spinner } from '../components/ui';
import { OrderDetailModal } from '../components/OrderDetailModal';
import { ReceiptModal } from '../components/Receipt';
import { ConfirmDialog } from '../components/Modal';
import { OrderStatusBadge, OrderTypeBadge } from '../components/Badges';
import type { TranslationKey } from '../i18n/translations';

type StatusFilter = 'all' | 'active' | OrderStatus;

const statusTabs: { value: StatusFilter; labelKey: TranslationKey }[] = [
  { value: 'all', labelKey: 'orders.filterAll' },
  { value: 'active', labelKey: 'orders.filterActive' },
  ...ORDER_STATUSES.map((status) => ({ value: status, labelKey: orderStatusKey(status) })),
];

interface PendingConfirm {
  order: Order;
  target: OrderStatus;
}

export function OrdersPage() {
  const { t, lang } = useLanguage();
  const apiError = useApiError();
  const { showToast } = useToast();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [typeFilter, setTypeFilter] = useState<'all' | OrderType>('all');
  const [search, setSearch] = useState('');

  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null);
  const [updatingTarget, setUpdatingTarget] = useState<OrderStatus | null>(null);
  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);

  const fetchOrders = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLoadError(null);
      try {
        const response = await api.get<LaravelCollection<Order>>('/orders');
        setOrders(response.data.data);
      } catch (error) {
        setLoadError(apiError(error, 'errors.loadFailed'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiError],
  );

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    if (confirmState) {
      const fresh = orders.find((order) => order.id === confirmState.order.id);
      if (!fresh) setConfirmState(null);
    }
  }, [orders, confirmState]);

  const counts = useMemo(() => {
    const result: Record<StatusFilter, number> = {
      all: orders.length,
      active: 0,
      pending: 0,
      preparing: 0,
      ready: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const order of orders) {
      result[order.status] += 1;
      if (isActiveOrderStatus(order.status)) result.active += 1;
    }
    return result;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter === 'active') {
        if (!isActiveOrderStatus(order.status)) return false;
      } else if (statusFilter !== 'all' && order.status !== statusFilter) {
        return false;
      }
      if (typeFilter !== 'all' && order.order_type !== typeFilter) return false;
      if (!query) return true;
      const tableNumber = order.table?.table_number?.toLowerCase() ?? '';
      return String(order.id).includes(query) || tableNumber.includes(query);
    });
  }, [orders, statusFilter, typeFilter, search]);

  const selectedOrder = useMemo(
    () => (selectedOrderId === null ? null : orders.find((order) => order.id === selectedOrderId) ?? null),
    [orders, selectedOrderId],
  );

  const performStatusUpdate = async (order: Order, target: OrderStatus) => {
    if (updatingOrderId !== null) return;
    setUpdatingOrderId(order.id);
    setUpdatingTarget(target);
    try {
      const response = await api.patch<LaravelResource<Order>>(`/orders/${order.id}/status`, {
        status: target,
      });
      const updated = response.data.data;
      setOrders((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      showToast(t('orders.statusUpdated'), 'success');
    } catch (error) {
      showToast(apiError(error, 'orders.statusFailed'), 'error');
    } finally {
      setUpdatingOrderId(null);
      setUpdatingTarget(null);
    }
  };

  const requestStatus = (order: Order, target: OrderStatus) => {
    if (updatingOrderId !== null) return;
    if (target === 'completed' || target === 'cancelled') {
      setConfirmState({ order, target });
      return;
    }
    void performStatusUpdate(order, target);
  };

  const handleConfirm = async () => {
    if (!confirmState) return;
    const { order, target } = confirmState;
    await performStatusUpdate(order, target);
    setConfirmState(null);
  };

  const renderCard = (order: Order) => {
    const items = order.order_items ?? [];
    const transitions = allowedOrderTransitions(order.status);
    const primaryTarget = transitions.find((target) => target !== 'cancelled') ?? null;
    const canCancel = transitions.includes('cancelled');
    const isUpdating = updatingOrderId === order.id;
    const itemsCount = items.reduce((sum, item) => sum + item.quantity, 0);

    return (
      <article key={order.id} className="card flex flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-lg font-extrabold text-slate-900">
              {t('orders.orderNumber')}
              {order.id}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-slate-400">
              {formatDateTime(order.created_at, lang)}
            </p>
          </div>
          <div className="flex flex-wrap justify-end gap-1.5">
            <OrderStatusBadge status={order.status} />
            <OrderTypeBadge type={order.order_type} />
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs">
          <div className="flex items-center gap-1.5 text-slate-600">
            <UtensilsCrossed className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-semibold">
              {order.table?.table_number ?? t('receipt.noTable')}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-600">
            <UserRound className="h-3.5 w-3.5 text-slate-400" />
            <span className="truncate font-semibold">
              {order.user?.name ?? t('orders.unknown')}
            </span>
          </div>
        </div>

        <ul className="mt-3 flex-1 space-y-1.5">
          {items.slice(0, 3).map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-bold text-slate-800">
                  {item.quantity}× {item.menu_item?.name ?? `#${item.menu_item_id}`}
                </span>
                {item.notes ? (
                  <p className="truncate text-[11px] font-medium text-amber-700">{item.notes}</p>
                ) : null}
              </div>
              <span className="shrink-0 font-semibold text-slate-500">
                {money(item.line_total)}
              </span>
            </li>
          ))}
          {items.length > 3 ? (
            <li className="text-[11px] font-semibold text-slate-400">
              +{items.length - 3} · {t('orders.itemsCount', { count: itemsCount })}
            </li>
          ) : null}
          {items.length === 0 ? (
            <li className="text-xs text-slate-400">{t('orders.noItems')}</li>
          ) : null}
        </ul>

        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
          <span className="text-xs font-semibold text-slate-500">
            {t('orders.itemsCount', { count: itemsCount })}
          </span>
          <span className="text-base font-extrabold text-brand-700">
            {money(order.total_amount)} {t('common.currency')}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {primaryTarget ? (
            <button
              type="button"
              className="btn-primary btn-sm flex-1"
              onClick={() => requestStatus(order, primaryTarget)}
              disabled={isUpdating}
            >
              {isUpdating && updatingTarget === primaryTarget ? (
                <Spinner className="h-3.5 w-3.5" />
              ) : primaryTarget === 'preparing' ? (
                <Play className="h-3.5 w-3.5" />
              ) : primaryTarget === 'ready' ? (
                <ChefHat className="h-3.5 w-3.5" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {primaryTarget === 'preparing'
                ? t('orders.startPreparing')
                : primaryTarget === 'ready'
                  ? t('orders.markReady')
                  : t('orders.completeOrder')}
            </button>
          ) : null}
          {canCancel ? (
            <button
              type="button"
              className="btn-secondary btn-sm text-rose-600 hover:bg-rose-50"
              onClick={() => requestStatus(order, 'cancelled')}
              disabled={isUpdating}
              title={t('orders.cancelOrder')}
            >
              {isUpdating && updatingTarget === 'cancelled' ? (
                <Spinner className="h-3.5 w-3.5" />
              ) : (
                <XCircle className="h-3.5 w-3.5" />
              )}
              {t('orders.cancelOrder')}
            </button>
          ) : null}
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setSelectedOrderId(order.id)}
          >
            <Eye className="h-3.5 w-3.5" />
            {t('common.details')}
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm px-2.5"
            onClick={() => setReceiptOrder(order)}
            title={t('orders.printReceipt')}
            aria-label={t('orders.printReceipt')}
          >
            <Printer className="h-3.5 w-3.5" />
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHeader
        title={t('orders.title')}
        subtitle={t('orders.subtitle')}
        actions={
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void fetchOrders(true)}
            disabled={refreshing || loading}
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </button>
        }
      />

      {loadError ? (
        <>
          <ErrorBanner message={loadError} />
          <button type="button" className="btn-secondary" onClick={() => void fetchOrders()}>
            {t('common.retry')}
          </button>
        </>
      ) : (
        <>
          <div className="card mb-4 p-3">
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {statusTabs.map((tab) => {
                const active = statusFilter === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => setStatusFilter(tab.value)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {t(tab.labelKey)}
                    <span
                      className={`rounded-full px-1.5 text-[10px] ${
                        active ? 'bg-white/20 text-white' : 'bg-white text-slate-500'
                      }`}
                    >
                      {counts[tab.value]}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_200px]">
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('orders.searchPlaceholder')}
                className="input"
                aria-label={t('orders.searchPlaceholder')}
              />
              <select
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value as 'all' | OrderType)}
                className="input"
                aria-label={t('orders.filterType')}
              >
                <option value="all">{t('orders.allTypes')}</option>
                {ORDER_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(orderTypeKey(type))}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <div className="card flex items-center justify-center gap-3 py-16 text-slate-500">
              <Spinner className="h-6 w-6 text-brand-600" />
              <span className="text-sm font-semibold">{t('common.loading')}</span>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<ClipboardList className="h-6 w-6" />}
                title={t('orders.noOrders')}
                hint={t('orders.noOrdersHint')}
              />
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredOrders.map(renderCard)}
            </div>
          )}
        </>
      )}

      <OrderDetailModal
        order={selectedOrder}
        open={selectedOrderId !== null && selectedOrder !== null}
        onClose={() => setSelectedOrderId(null)}
        onRequestStatus={requestStatus}
        onPrint={(order) => setReceiptOrder(order)}
        updating={updatingOrderId !== null}
        updatingTarget={updatingTarget}
      />

      <ReceiptModal
        order={receiptOrder}
        open={receiptOrder !== null}
        onClose={() => setReceiptOrder(null)}
      />

      <ConfirmDialog
        open={confirmState !== null}
        title={
          confirmState?.target === 'completed'
            ? t('orders.completeConfirmTitle')
            : t('orders.cancelConfirmTitle')
        }
        message={
          confirmState?.target === 'completed'
            ? t('orders.completeConfirmMessage', { id: confirmState.order.id })
            : t('orders.cancelConfirmMessage', { id: confirmState?.order.id ?? '' })
        }
        confirmLabel={
          confirmState?.target === 'completed'
            ? t('orders.completeOrder')
            : t('orders.cancelOrder')
        }
        tone={confirmState?.target === 'completed' ? 'primary' : 'danger'}
        loading={updatingOrderId !== null}
        onCancel={() => {
          if (updatingOrderId === null) setConfirmState(null);
        }}
        onConfirm={() => void handleConfirm()}
      />
    </div>
  );
}

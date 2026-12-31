import { useState } from 'react';
import { CheckCircle2, ChefHat, Play, Printer, XCircle } from 'lucide-react';
import type { Order, OrderStatus } from '../types/api';
import { useLanguage } from '../i18n/LanguageContext';
import {
  allowedOrderTransitions,
  formatDateTime,
  money,
  orderStatusKey,
  orderTypeKey,
} from '../lib/format';
import { Modal } from './Modal';
import { OrderStatusBadge, OrderTypeBadge } from './Badges';
import { Spinner } from './ui';

interface OrderDetailModalProps {
  order: Order | null;
  open: boolean;
  onClose: () => void;
  onRequestStatus: (order: Order, target: OrderStatus) => void;
  onPrint: (order: Order) => void;
  updating?: boolean;
  updatingTarget?: OrderStatus | null;
}

function transitionLabelKey(target: OrderStatus) {
  switch (target) {
    case 'preparing':
      return 'orders.startPreparing' as const;
    case 'ready':
      return 'orders.markReady' as const;
    case 'completed':
      return 'orders.completeOrder' as const;
    default:
      return 'orders.cancelOrder' as const;
  }
}

export function OrderDetailModal({
  order,
  open,
  onClose,
  onRequestStatus,
  onPrint,
  updating = false,
  updatingTarget = null,
}: OrderDetailModalProps) {
  const { t, lang } = useLanguage();
  const [confirmCancel, setConfirmCancel] = useState(false);

  if (!order) return null;

  const items = order.order_items ?? [];
  const transitions = allowedOrderTransitions(order.status);

  const requestStatus = (target: OrderStatus) => {
    if (target === 'cancelled' && !confirmCancel) {
      setConfirmCancel(true);
      return;
    }
    setConfirmCancel(false);
    onRequestStatus(order, target);
  };

  return (
    <Modal
      open={open}
      title={`${t('orders.orderDetails')} #${order.id}`}
      onClose={() => {
        setConfirmCancel(false);
        onClose();
      }}
      size="lg"
      footer={
        <>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onPrint(order)}
            disabled={updating}
          >
            <Printer className="h-4 w-4" />
            {t('orders.printReceipt')}
          </button>
          <div className="flex-1" />
          {transitions.map((target) => {
            const isUpdating = updating && updatingTarget === target;
            const isCancel = target === 'cancelled';
            const isComplete = target === 'completed';
            const isReady = target === 'ready';
            const isPreparing = target === 'preparing';
            const buttonClass = isCancel
              ? 'btn-danger'
              : isComplete
                ? 'btn-primary'
                : 'btn-secondary';
            return (
              <button
                key={target}
                type="button"
                className={buttonClass}
                onClick={() => requestStatus(target)}
                disabled={updating}
              >
                {isUpdating ? (
                  <Spinner className="h-4 w-4" />
                ) : isPreparing ? (
                  <Play className="h-4 w-4" />
                ) : isReady ? (
                  <ChefHat className="h-4 w-4" />
                ) : isComplete ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                {t(transitionLabelKey(target))}
              </button>
            );
          })}
        </>
      }
    >
      {confirmCancel ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
          <span>{t('orders.cancelConfirmMessage', { id: order.id })}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setConfirmCancel(false)}
              disabled={updating}
            >
              {t('common.no')}
            </button>
            <button
              type="button"
              className="btn-danger btn-sm"
              onClick={() => requestStatus('cancelled')}
              disabled={updating}
            >
              {t('orders.cancelOrder')}
            </button>
          </div>
        </div>
      ) : null}

      <div className="mb-4 grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
            {t('common.status')}
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <OrderStatusBadge status={order.status} />
            <OrderTypeBadge type={order.order_type} />
          </div>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
            {t('orders.table')}
          </p>
          <p className="mt-1 text-sm font-bold text-slate-800">
            {order.table?.table_number ?? t('receipt.noTable')}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
            {t('orders.cashier')}
          </p>
          <p className="mt-1 text-sm font-bold text-slate-800">
            {order.user?.name ?? t('orders.unknown')}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
            {t('common.createdAt')}
          </p>
          <p className="mt-1 text-sm font-bold text-slate-800">
            {formatDateTime(order.created_at, lang)}
          </p>
        </div>
      </div>

      <h3 className="mb-2 text-sm font-extrabold text-slate-800">
        {t('orders.items')}{' '}
        <span className="font-semibold text-slate-400">({items.length})</span>
      </h3>

      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {items.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-slate-500">{t('orders.noItems')}</p>
        ) : (
          items.map((item) => (
            <div key={item.id} className="flex items-start gap-3 px-4 py-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-extrabold text-white">
                ×{item.quantity}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-800">
                  {item.menu_item?.name ?? `#${item.menu_item_id}`}
                </p>
                {item.notes ? (
                  <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800">
                    {t('orders.orderNotes')}: {item.notes}
                  </p>
                ) : null}
                <p className="mt-1 text-xs text-slate-500">
                  {item.quantity} × {money(item.unit_price)} {t('common.currency')}
                </p>
              </div>
              <p className="text-sm font-extrabold text-slate-800">
                {money(item.line_total)} {t('common.currency')}
              </p>
            </div>
          ))
        )}
      </div>

      {order.notes ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="text-xs font-extrabold uppercase tracking-wide text-amber-700">
            {t('orders.orderNotes')}
          </p>
          <p className="mt-1 font-medium">{order.notes}</p>
        </div>
      ) : null}

      <div className="mt-4 ms-auto w-full max-w-xs space-y-1.5 rounded-xl bg-slate-50 p-4 text-sm">
        <div className="flex justify-between">
          <span className="text-slate-500">{t('receipt.subtotal')}</span>
          <span className="font-semibold">{money(order.subtotal)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">{t('receipt.discount')}</span>
          <span className="font-semibold">- {money(order.discount)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">{t('receipt.tax')}</span>
          <span className="font-semibold">{money(order.tax)}</span>
        </div>
        <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
          <span>{t('receipt.grandTotal')}</span>
          <span>
            {money(order.total_amount)} {t('common.currency')}
          </span>
        </div>
      </div>

      <p className="mt-3 text-xs text-slate-400">
        {t('orders.filterStatus')}: {t(orderStatusKey(order.status))} · {t(orderTypeKey(order.order_type))}
      </p>
    </Modal>
  );
}

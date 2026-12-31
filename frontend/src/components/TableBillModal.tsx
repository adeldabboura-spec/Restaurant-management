import { useEffect, useState } from 'react';
import {
  Plus,
  Printer,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import { useApiError } from '../hooks/useApiError';
import { useLanguage } from '../i18n/LanguageContext';
import { useToast } from './Toast';
import { formatDateTime, money } from '../lib/format';
import type {
  LaravelResource,
  Order,
  TableBill,
  TableBillSettlement,
} from '../types/api';
import { EmptyState, ErrorBanner, Spinner } from './ui';
import { Modal, ConfirmDialog } from './Modal';
import { OrderStatusBadge, TableStatusBadge } from './Badges';

interface TableBillModalProps {
  tableId: number | null;
  open: boolean;
  onClose: () => void;
  onAddOrder: (tableId: number) => void;
  onSettled: (tableId: number) => void;
}

export function TableBillReceipt({ bill }: { bill: TableBill }) {
  const { t, lang, dir } = useLanguage();

  return (
    <div className="print-area mx-auto w-full max-w-lg bg-white p-5 text-slate-900" dir={dir}>
      <div className="text-center">
        <h2 className="text-xl font-extrabold tracking-tight">{t('receipt.restaurantName')}</h2>
        <p className="mt-1 text-xs font-semibold uppercase tracking-widest text-slate-500">
          {t('tableBill.receiptTitle')}
        </p>
      </div>

      <div className="my-3 border-t border-dashed border-slate-300" />

      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
        <span className="text-slate-500">{t('receipt.table')}</span>
        <span className="text-end font-bold">
          {bill.table.table_number} · {bill.table.capacity} {t('pos.seats')}
        </span>
        <span className="text-slate-500">{t('receipt.date')}</span>
        <span className="text-end">{formatDateTime(new Date().toISOString(), lang)}</span>
        <span className="text-slate-500">{t('tableBill.openOrders')}</span>
        <span className="text-end font-semibold">
          {bill.orders.map((order) => `#${order.id}`).join(', ')}
        </span>
      </div>

      <div className="my-3 border-t border-dashed border-slate-300" />

      <h3 className="mb-2 text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
        {t('tableBill.itemsTitle')}
      </h3>

      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-slate-200 text-[11px] text-slate-500">
            <th className="pb-1.5 text-start font-semibold">{t('tableBill.item')}</th>
            <th className="pb-1.5 text-center font-semibold">{t('tableBill.qty')}</th>
            <th className="pb-1.5 text-center font-semibold">{t('tableBill.unitPrice')}</th>
            <th className="pb-1.5 text-end font-semibold">{t('tableBill.lineTotal')}</th>
          </tr>
        </thead>
        <tbody>
          {bill.items.map((item) => (
            <tr key={`${item.menu_item_id}-${item.unit_price}`}>
              <td className="pt-2 font-semibold">{item.item_name}</td>
              <td className="pt-2 text-center">{item.total_quantity}</td>
              <td className="pt-2 text-center">{money(item.unit_price)}</td>
              <td className="pt-2 text-end font-semibold">{money(item.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="my-3 border-t border-dashed border-slate-300" />

      <div className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-slate-500">{t('tableBill.subtotal')}</span>
          <span className="font-semibold">{money(bill.subtotal)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">{t('tableBill.discount')}</span>
          <span className="font-semibold">- {money(bill.discount)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">{t('tableBill.tax')}</span>
          <span className="font-semibold">{money(bill.tax)}</span>
        </div>
        <div className="mt-2 flex items-center justify-between border-t border-slate-300 pt-2 text-sm">
          <span className="font-extrabold">{t('tableBill.grandTotal')}</span>
          <span className="font-extrabold">
            {money(bill.total)} {t('common.currency')}
          </span>
        </div>
      </div>

      <div className="my-3 border-t border-dashed border-slate-300" />
      <p className="text-center text-xs font-semibold text-slate-600">{t('receipt.thanks')}</p>
    </div>
  );
}

function OpenOrderCard({ order }: { order: Order }) {
  const { t, lang } = useLanguage();
  const items = order.order_items ?? [];

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-extrabold text-slate-900">
            {t('tableBill.orderLabel', { id: order.id })}
          </span>
          <OrderStatusBadge status={order.status} />
        </div>
        <span className="text-sm font-extrabold text-brand-700">
          {money(order.total_amount)} {t('common.currency')}
        </span>
      </div>
      <p className="mt-0.5 text-[11px] text-slate-400">{formatDateTime(order.created_at, lang)}</p>
      <ul className="mt-2 space-y-1 border-t border-dashed border-slate-200 pt-2 text-xs">
        {items.map((item) => (
          <li key={item.id} className="flex items-start justify-between gap-2">
            <span className="min-w-0 text-slate-700">
              <span className="font-semibold">{item.menu_item?.name ?? `#${item.menu_item_id}`}</span>
              <span className="text-slate-500"> × {item.quantity}</span>
              {item.notes ? (
                <span className="block text-[11px] italic text-slate-400">{item.notes}</span>
              ) : null}
            </span>
            <span className="shrink-0 font-semibold text-slate-600">{money(item.line_total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TableBillModal({
  tableId,
  open,
  onClose,
  onAddOrder,
  onSettled,
}: TableBillModalProps) {
  const { t } = useLanguage();
  const apiError = useApiError();
  const { showToast } = useToast();

  const [bill, setBill] = useState<TableBill | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [settling, setSettling] = useState(false);

  useEffect(() => {
    if (!open || tableId === null) {
      setBill(null);
      setError(null);
      setLoading(false);
      setConfirmOpen(false);
      return;
    }

    let cancelled = false;
    setBill(null);
    setError(null);
    setConfirmOpen(false);
    setLoading(true);

    const loadBill = async () => {
      try {
        const response = await api.get<LaravelResource<TableBill>>(`/tables/${tableId}/bill`);
        if (!cancelled) setBill(response.data.data);
      } catch (err) {
        if (!cancelled) setError(apiError(err, 'tableBill.loadFailed'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadBill();

    return () => {
      cancelled = true;
    };
  }, [open, tableId, reloadToken, apiError]);

  const handleConfirmSettle = async () => {
    if (tableId === null || settling) return;
    setSettling(true);
    try {
      const response = await api.post<LaravelResource<TableBillSettlement>>(
        `/tables/${tableId}/settle`,
      );
      const result = response.data.data;
      setConfirmOpen(false);
      showToast(t('tableBill.settledToast', { table: result.table.table_number }), 'success');
      onSettled(tableId);
    } catch (err) {
      setConfirmOpen(false);
      showToast(apiError(err, 'tableBill.settleFailed'), 'error');
      setReloadToken((current) => current + 1);
    } finally {
      setSettling(false);
    }
  };

  const hasOpenOrders = bill !== null && bill.orders_count > 0;

  return (
    <>
      <Modal
        open={open}
        title={t('tableBill.title')}
        onClose={onClose}
        size="lg"
        printable
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={onClose} disabled={settling}>
              {t('tableBill.close')}
            </button>
            {bill ? (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onAddOrder(bill.table.id)}
                disabled={settling}
              >
                <Plus className="h-4 w-4" />
                {t('tableBill.addOrder')}
              </button>
            ) : null}
            {hasOpenOrders && bill ? (
              <>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => window.print()}
                  disabled={settling || loading}
                >
                  <Printer className="h-4 w-4" />
                  {t('tableBill.print')}
                </button>
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => setConfirmOpen(true)}
                  disabled={settling || loading}
                >
                  {settling ? (
                    <Spinner className="h-4 w-4" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  {settling ? t('tableBill.settling') : t('tableBill.settle')}
                </button>
              </>
            ) : null}
          </>
        }
      >
        {loading ? (
          <div className="flex items-center justify-center gap-3 py-12 text-slate-500">
            <Spinner className="h-6 w-6 text-brand-600" />
            <span className="text-sm font-semibold">{t('common.loading')}</span>
          </div>
        ) : error ? (
          <div>
            <ErrorBanner message={error} />
            <div className="flex justify-center">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setReloadToken((current) => current + 1)}
              >
                <RefreshCw className="h-4 w-4" />
                {t('common.refresh')}
              </button>
            </div>
          </div>
        ) : bill ? (
          <div className="space-y-4">
            <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                  <ReceiptText className="h-4 w-4 text-brand-600" />
                  {t('tableBill.tableLabel', { table: bill.table.table_number })}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {t('tableBill.subtitle', { table: bill.table.table_number })}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                  <Users className="h-3.5 w-3.5" />
                  {bill.table.capacity} {t('pos.seats')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <TableStatusBadge status={bill.table.status} />
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setReloadToken((current) => current + 1)}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {t('common.refresh')}
                </button>
              </div>
            </div>

            {hasOpenOrders ? (
              <>
                <div className="no-print">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      {t('tableBill.openOrders')}
                    </h3>
                    <span className="badge bg-slate-100 text-slate-600">
                      {t('tableBill.ordersCount', { count: bill.orders_count })}
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {bill.orders.map((order) => (
                      <OpenOrderCard key={order.id} order={order} />
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 sm:p-4">
                  <TableBillReceipt bill={bill} />
                </div>
              </>
            ) : (
              <div className="no-print">
                <EmptyState
                  icon={<ReceiptText className="h-6 w-6" />}
                  title={t('tableBill.noOpenOrders')}
                  hint={t('tableBill.noOpenOrdersHint')}
                />
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        title={t('tableBill.settleConfirmTitle')}
        message={t('tableBill.settleConfirmMessage', {
          count: bill?.orders_count ?? 0,
          table: bill?.table.table_number ?? '',
        })}
        confirmLabel={t('tableBill.settle')}
        cancelLabel={t('common.cancel')}
        tone="danger"
        loading={settling}
        onCancel={() => {
          if (!settling) setConfirmOpen(false);
        }}
        onConfirm={() => void handleConfirmSettle()}
      />
    </>
  );
}

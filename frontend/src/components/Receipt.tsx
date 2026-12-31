import { Fragment } from 'react';
import { Printer } from 'lucide-react';
import type { Order } from '../types/api';
import { useLanguage } from '../i18n/LanguageContext';
import { formatDateTime, money, orderStatusKey, orderTypeKey } from '../lib/format';
import { Modal } from './Modal';

export function Receipt({ order }: { order: Order }) {
  const { t, lang, dir } = useLanguage();
  const items = order.order_items ?? [];

  return (
    <div className="print-area mx-auto w-full max-w-sm bg-white p-5 text-slate-900" dir={dir}>
      <div className="text-center">
        <h2 className="text-xl font-extrabold tracking-tight">{t('receipt.restaurantName')}</h2>
        <p className="mt-1 text-xs font-semibold uppercase tracking-widest text-slate-500">
          {t('receipt.title')}
        </p>
      </div>

      <div className="my-3 border-t border-dashed border-slate-300" />

      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
        <span className="text-slate-500">{t('receipt.orderNo')}</span>
        <span className="text-end font-bold">#{order.id}</span>
        <span className="text-slate-500">{t('receipt.date')}</span>
        <span className="text-end">{formatDateTime(order.created_at, lang)}</span>
        <span className="text-slate-500">{t('receipt.type')}</span>
        <span className="text-end font-semibold">{t(orderTypeKey(order.order_type))}</span>
        <span className="text-slate-500">{t('receipt.table')}</span>
        <span className="text-end font-semibold">
          {order.table?.table_number ?? t('receipt.noTable')}
        </span>
        <span className="text-slate-500">{t('receipt.cashier')}</span>
        <span className="text-end">{order.user?.name ?? t('orders.unknown')}</span>
        <span className="text-slate-500">{t('receipt.status')}</span>
        <span className="text-end font-semibold">{t(orderStatusKey(order.status))}</span>
      </div>

      <div className="my-3 border-t border-dashed border-slate-300" />

      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-slate-200 text-[11px] text-slate-500">
            <th className="pb-1.5 text-start font-semibold">{t('receipt.item')}</th>
            <th className="pb-1.5 text-center font-semibold">{t('receipt.qty')}</th>
            <th className="pb-1.5 text-center font-semibold">{t('receipt.price')}</th>
            <th className="pb-1.5 text-end font-semibold">{t('receipt.lineTotal')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <Fragment key={item.id}>
              <tr>
                <td className="pt-2 font-semibold">{item.menu_item?.name ?? `#${item.menu_item_id}`}</td>
                <td className="pt-2 text-center">{item.quantity}</td>
                <td className="pt-2 text-center">{money(item.unit_price)}</td>
                <td className="pt-2 text-end font-semibold">{money(item.line_total)}</td>
              </tr>
              {item.notes ? (
                <tr>
                  <td colSpan={4} className="pb-0.5 pt-0.5 text-[11px] italic text-slate-600">
                    {t('receipt.notes')}: {item.notes}
                  </td>
                </tr>
              ) : null}
            </Fragment>
          ))}
        </tbody>
      </table>

      <div className="my-3 border-t border-dashed border-slate-300" />

      <div className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-slate-500">{t('receipt.subtotal')}</span>
          <span className="font-semibold">{money(order.subtotal)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">{t('receipt.discount')}</span>
          <span className="font-semibold">- {money(order.discount)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">{t('receipt.tax')}</span>
          <span className="font-semibold">{money(order.tax)}</span>
        </div>
        <div className="mt-2 flex items-center justify-between border-t border-slate-300 pt-2 text-sm">
          <span className="font-extrabold">{t('receipt.grandTotal')}</span>
          <span className="font-extrabold">
            {money(order.total_amount)} {t('common.currency')}
          </span>
        </div>
      </div>

      {order.notes ? (
        <>
          <div className="my-3 border-t border-dashed border-slate-300" />
          <p className="text-xs">
            <span className="font-bold">{t('receipt.orderNotes')}: </span>
            <span className="text-slate-700">{order.notes}</span>
          </p>
        </>
      ) : null}

      <div className="my-3 border-t border-dashed border-slate-300" />
      <p className="text-center text-xs font-semibold text-slate-600">{t('receipt.thanks')}</p>
    </div>
  );
}

export function ReceiptModal({
  order,
  open,
  onClose,
  notice,
}: {
  order: Order | null;
  open: boolean;
  onClose: () => void;
  notice?: string;
}) {
  const { t } = useLanguage();
  if (!order) return null;

  return (
    <Modal
      open={open}
      title={t('receipt.title')}
      onClose={onClose}
      size="md"
      printable
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t('receipt.close')}
          </button>
          <button type="button" className="btn-primary" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            {t('receipt.print')}
          </button>
        </>
      }
    >
      {notice ? (
        <div className="no-print mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          {notice}
        </div>
      ) : null}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 sm:p-4">
        <Receipt order={order} />
      </div>
    </Modal>
  );
}

import type { OrderStatus, OrderType, ReservationStatus, TableStatus } from '../types/api';
import { useLanguage } from '../i18n/LanguageContext';
import {
  orderStatusKey,
  orderTypeKey,
  reservationStatusKey,
  tableStatusKey,
} from '../lib/format';
import { Bike, ShoppingBag, Utensils } from 'lucide-react';

const orderStatusClasses: Record<OrderStatus, string> = {
  pending: 'bg-amber-100 text-amber-800',
  preparing: 'bg-sky-100 text-sky-800',
  ready: 'bg-violet-100 text-violet-800',
  completed: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-rose-100 text-rose-800',
};

const tableStatusClasses: Record<TableStatus, string> = {
  available: 'bg-emerald-100 text-emerald-800',
  occupied: 'bg-rose-100 text-rose-800',
  reserved: 'bg-amber-100 text-amber-800',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { t } = useLanguage();
  return (
    <span className={`badge ${orderStatusClasses[status]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {t(orderStatusKey(status))}
    </span>
  );
}

export function TableStatusBadge({ status }: { status: TableStatus }) {
  const { t } = useLanguage();
  return <span className={`badge ${tableStatusClasses[status]}`}>{t(tableStatusKey(status))}</span>;
}

const orderTypeClasses: Record<OrderType, string> = {
  dine_in: 'bg-brand-50 text-brand-700',
  takeaway: 'bg-indigo-50 text-indigo-700',
  delivery: 'bg-teal-50 text-teal-700',
};

const reservationStatusClasses: Record<ReservationStatus, string> = {
  pending: 'bg-amber-100 text-amber-800',
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-rose-100 text-rose-800',
  cancelled: 'bg-slate-100 text-slate-700',
};

export function ReservationStatusBadge({ status }: { status: ReservationStatus }) {
  const { t } = useLanguage();
  return (
    <span className={`badge ${reservationStatusClasses[status]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {t(reservationStatusKey(status))}
    </span>
  );
}

export function OrderTypeBadge({ type }: { type: OrderType }) {
  const { t } = useLanguage();
  const Icon = type === 'dine_in' ? Utensils : type === 'takeaway' ? ShoppingBag : Bike;
  return (
    <span className={`badge ${orderTypeClasses[type]}`}>
      <Icon className="h-3.5 w-3.5" />
      {t(orderTypeKey(type))}
    </span>
  );
}

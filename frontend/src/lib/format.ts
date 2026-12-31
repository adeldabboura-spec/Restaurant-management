import type { OrderStatus, OrderType, ReservationStatus, TableStatus, UserRole } from '../types/api';
import type { TranslationKey } from '../i18n/translations';

export function toNumber(value: string | number | null | undefined): number {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
}

export function money(value: string | number | null | undefined): string {
  return toNumber(value).toFixed(2);
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatDateTime(value: string | null | undefined, lang: 'ar' | 'en'): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatTime(value: string | null | undefined, lang: 'ar' | 'en'): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export const ORDER_STATUSES: OrderStatus[] = ['pending', 'preparing', 'ready', 'completed', 'cancelled'];
export const ACTIVE_ORDER_STATUSES: OrderStatus[] = ['pending', 'preparing', 'ready'];
export const ORDER_TYPES: OrderType[] = ['dine_in', 'takeaway', 'delivery'];
export const TABLE_STATUSES: TableStatus[] = ['available', 'occupied', 'reserved'];
export const USER_ROLES: UserRole[] = ['admin', 'cashier', 'kitchen'];
export const RESERVATION_STATUSES: ReservationStatus[] = ['pending', 'approved', 'rejected', 'cancelled'];

const orderStatusKeys: Record<OrderStatus, TranslationKey> = {
  pending: 'status.pending',
  preparing: 'status.preparing',
  ready: 'status.ready',
  completed: 'status.completed',
  cancelled: 'status.cancelled',
};

const orderTypeKeys: Record<OrderType, TranslationKey> = {
  dine_in: 'type.dine_in',
  takeaway: 'type.takeaway',
  delivery: 'type.delivery',
};

const tableStatusKeys: Record<TableStatus, TranslationKey> = {
  available: 'status.available',
  occupied: 'status.occupied',
  reserved: 'status.reserved',
};

const roleKeys: Record<UserRole, TranslationKey> = {
  admin: 'role.admin',
  cashier: 'role.cashier',
  kitchen: 'role.kitchen',
};

const reservationStatusKeys: Record<ReservationStatus, TranslationKey> = {
  pending: 'reservationStatus.pending',
  approved: 'reservationStatus.approved',
  rejected: 'reservationStatus.rejected',
  cancelled: 'reservationStatus.cancelled',
};

export function reservationStatusKey(status: ReservationStatus): TranslationKey {
  return reservationStatusKeys[status] ?? 'reservationStatus.pending';
}

export function orderStatusKey(status: OrderStatus): TranslationKey {
  return orderStatusKeys[status] ?? 'status.pending';
}

export function orderTypeKey(type: OrderType): TranslationKey {
  return orderTypeKeys[type] ?? 'type.dine_in';
}

export function tableStatusKey(status: TableStatus): TranslationKey {
  return tableStatusKeys[status] ?? 'status.available';
}

export function roleKey(role: UserRole): TranslationKey {
  return roleKeys[role] ?? 'role.cashier';
}

export function isActiveOrderStatus(status: OrderStatus): boolean {
  return ACTIVE_ORDER_STATUSES.includes(status);
}

/** Allowed next states for cashier/admin order workflow (matches backend). */
export function allowedOrderTransitions(status: OrderStatus): OrderStatus[] {
  switch (status) {
    case 'pending':
      return ['preparing', 'cancelled'];
    case 'preparing':
      return ['ready', 'cancelled'];
    case 'ready':
      return ['completed', 'cancelled'];
    default:
      return [];
  }
}

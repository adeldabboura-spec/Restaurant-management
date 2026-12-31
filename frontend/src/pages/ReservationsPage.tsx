import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  CalendarClock,
  Check,
  Clock,
  ExternalLink,
  Phone,
  RefreshCw,
  Search,
  StickyNote,
  UserRound,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useApiError } from '../hooks/useApiError';
import { useLanguage } from '../i18n/LanguageContext';
import { useToast } from '../components/Toast';
import { RESERVATION_STATUSES, formatDateTime, reservationStatusKey } from '../lib/format';
import type {
  LaravelCollection,
  LaravelResource,
  Reservation,
  ReservationStatus,
} from '../types/api';
import { EmptyState, ErrorBanner, PageHeader, Spinner } from '../components/ui';
import { ReservationStatusBadge } from '../components/Badges';
import { ConfirmDialog } from '../components/Modal';

type StatusFilter = 'all' | ReservationStatus;
type PendingAction = 'approve' | 'reject';

interface ConfirmState {
  reservation: Reservation;
  action: PendingAction;
}

export function ReservationsPage() {
  const { t, lang } = useLanguage();
  const { showToast } = useToast();
  const apiError = useApiError();

  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [search, setSearch] = useState('');
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [processing, setProcessing] = useState(false);

  const fetchReservations = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (mode === 'refresh') setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const response = await api.get<LaravelCollection<Reservation>>('/reservations');
        setReservations(response.data.data);
      } catch (caught) {
        const message = apiError(caught, 'reservations.loadFailed');
        setError(message);
        if (mode === 'refresh') showToast(message, 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiError, showToast],
  );

  useEffect(() => {
    void fetchReservations('initial');
  }, [fetchReservations]);

  const counts = useMemo(() => {
    const map: Record<StatusFilter, number> = {
      all: reservations.length,
      pending: 0,
      approved: 0,
      rejected: 0,
      cancelled: 0,
    };
    for (const reservation of reservations) {
      map[reservation.status] += 1;
    }
    return map;
  }, [reservations]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();

    return reservations.filter((reservation) => {
      if (statusFilter !== 'all' && reservation.status !== statusFilter) return false;
      if (query === '') return true;

      const haystack = [
        reservation.customer_name,
        reservation.customer_phone,
        reservation.table?.table_number ?? '',
        `#${reservation.id}`,
        String(reservation.id),
        reservation.notes ?? '',
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(query);
    });
  }, [reservations, statusFilter, search]);

  const openConfirm = (reservation: Reservation, action: PendingAction) => {
    setConfirmState({ reservation, action });
  };

  const closeConfirm = () => {
    if (processing) return;
    setConfirmState(null);
  };

  const handleConfirm = async () => {
    if (!confirmState || processing) return;
    const { reservation, action } = confirmState;

    setProcessing(true);
    try {
      const response = await api.patch<LaravelResource<Reservation>>(
        `/reservations/${reservation.id}/${action}`,
      );
      const updated = response.data.data;
      setReservations((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setConfirmState(null);
      showToast(
        t(action === 'approve' ? 'reservations.approved' : 'reservations.rejected'),
        'success',
      );
    } catch (caught) {
      showToast(
        apiError(
          caught,
          action === 'approve' ? 'reservations.approveFailed' : 'reservations.rejectFailed',
        ),
        'error',
      );
    } finally {
      setProcessing(false);
    }
  };

  const tabs: StatusFilter[] = ['all', 'pending', ...RESERVATION_STATUSES.filter((status) => status !== 'pending')];

  const tabLabel = (tab: StatusFilter): string =>
    tab === 'all' ? t('reservations.all') : t(reservationStatusKey(tab));

  const tableLabel = (reservation: Reservation): string =>
    reservation.table
      ? t('reserve.tableLabel', { table: reservation.table.table_number })
      : t('reservations.deletedTable');

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        title={t('reservations.title')}
        subtitle={t('reservations.subtitle')}
        actions={
          <>
            <Link to="/reserve" className="btn-secondary">
              <ExternalLink className="h-4 w-4" />
              {t('reservations.openPublicPage')}
            </Link>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void fetchReservations('refresh')}
              disabled={loading || refreshing}
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </button>
          </>
        }
      />

      {error && reservations.length === 0 ? (
        <>
          <ErrorBanner message={error} />
          <button type="button" className="btn-secondary" onClick={() => void fetchReservations('initial')}>
            <RefreshCw className="h-4 w-4" />
            {t('common.retry')}
          </button>
        </>
      ) : loading ? (
        <div className="card flex items-center justify-center gap-3 py-16 text-slate-500">
          <Spinner className="h-6 w-6 text-brand-600" />
          <span className="text-sm font-semibold">{t('common.loading')}</span>
        </div>
      ) : (
        <>
          {error ? <ErrorBanner message={error} /> : null}

          <div className="card mb-5 p-4">
            <div className="flex flex-wrap items-center gap-2">
              {tabs.map((tab) => {
                const active = statusFilter === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                      active
                        ? 'bg-brand-500 text-white shadow-sm shadow-brand-900/20'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {tabLabel(tab)}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        active ? 'bg-white/20 text-white' : 'bg-white text-slate-500'
                      }`}
                    >
                      {counts[tab]}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative mt-3">
              <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('reservations.searchPlaceholder')}
                className="input ps-9"
                aria-label={t('reservations.searchPlaceholder')}
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<CalendarCheck className="h-6 w-6" />}
                title={
                  reservations.length === 0
                    ? t('reservations.empty')
                    : t('reservations.emptyFilter')
                }
                hint={
                  reservations.length === 0
                    ? t('reservations.emptyHint')
                    : t('reservations.emptyFilterHint')
                }
                action={
                  reservations.length === 0 ? (
                    <Link to="/reserve" className="btn-primary btn-sm">
                      <ExternalLink className="h-3.5 w-3.5" />
                      {t('reservations.openPublicPage')}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => {
                        setStatusFilter('all');
                        setSearch('');
                      }}
                    >
                      {t('reservations.all')}
                    </button>
                  )
                }
              />
            </div>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {filtered.map((reservation) => {
                const isPending = reservation.status === 'pending';
                const createdAt = reservation.created_at;
                return (
                  <article
                    key={reservation.id}
                    className="card flex flex-col overflow-hidden p-0"
                  >
                    <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                          <UserRound className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <h2 className="truncate text-sm font-extrabold text-slate-900">
                            {reservation.customer_name}
                          </h2>
                          <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                            {t('reservations.requestLabel', { id: reservation.id })}
                          </p>
                        </div>
                      </div>
                      <ReservationStatusBadge status={reservation.status} />
                    </div>

                    <div className="grid flex-1 gap-3 px-5 py-4 sm:grid-cols-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          {t('reservations.phone')}
                        </p>
                        <a
                          href={`tel:${reservation.customer_phone.replace(/[^0-9+]/g, '')}`}
                          className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-brand-700 hover:underline"
                          dir="ltr"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          {reservation.customer_phone}
                        </a>
                      </div>

                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          {t('reservations.table')}
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 text-sm font-extrabold text-slate-800">
                          <UtensilsCrossed className="h-3.5 w-3.5 text-slate-400" />
                          {tableLabel(reservation)}
                        </p>
                      </div>

                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          {t('reservations.reservedFor')}
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 text-sm font-extrabold text-slate-800">
                          <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                          {formatDateTime(reservation.reserved_for, lang)}
                        </p>
                      </div>

                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          {t('reservations.partySize')}
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 text-sm font-extrabold text-slate-800">
                          <Users className="h-3.5 w-3.5 text-slate-400" />
                          {t('reservations.guests', { count: reservation.party_size })}
                        </p>
                      </div>

                      {reservation.notes ? (
                        <div className="sm:col-span-2">
                          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                            {t('reservations.notes')}
                          </p>
                          <p className="mt-1 flex items-start gap-1.5 whitespace-pre-line text-sm font-medium text-slate-700">
                            <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                            {reservation.notes}
                          </p>
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {t('reservations.createdAt')}:{' '}
                        {createdAt ? formatDateTime(createdAt, lang) : '—'}
                      </span>

                      {isPending ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className="btn-danger btn-sm"
                            onClick={() => openConfirm(reservation, 'reject')}
                            disabled={processing}
                          >
                            <X className="h-3.5 w-3.5" />
                            {t('reservations.reject')}
                          </button>
                          <button
                            type="button"
                            className="btn-success btn-sm"
                            onClick={() => openConfirm(reservation, 'approve')}
                            disabled={processing}
                          >
                            <Check className="h-3.5 w-3.5" />
                            {t('reservations.approve')}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmState !== null}
        title={
          confirmState?.action === 'approve'
            ? t('reservations.approveTitle')
            : t('reservations.rejectTitle')
        }
        message={
          confirmState
            ? confirmState.action === 'approve'
              ? t('reservations.approveMessage', {
                  id: confirmState.reservation.id,
                  name: confirmState.reservation.customer_name,
                  table: tableLabel(confirmState.reservation),
                  time: formatDateTime(confirmState.reservation.reserved_for, lang),
                })
              : t('reservations.rejectMessage', {
                  id: confirmState.reservation.id,
                  name: confirmState.reservation.customer_name,
                })
            : ''
        }
        confirmLabel={
          confirmState?.action === 'approve'
            ? t('reservations.approve')
            : t('reservations.reject')
        }
        tone={confirmState?.action === 'approve' ? 'primary' : 'danger'}
        loading={processing}
        onCancel={closeConfirm}
        onConfirm={() => void handleConfirm()}
      />
    </div>
  );
}

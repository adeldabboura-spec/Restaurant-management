import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Languages,
  Phone,
  RefreshCw,
  StickyNote,
  UserRound,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../lib/api';
import { useApiError } from '../hooks/useApiError';
import { useLanguage } from '../i18n/LanguageContext';
import { firstFieldError, parseApiError } from '../lib/apiError';
import { formatDateTime } from '../lib/format';
import type {
  LaravelResource,
  PublicTable,
  PublicTablesResponse,
  Reservation,
} from '../types/api';
import { EmptyState, ErrorBanner, Spinner } from '../components/ui';
import { ReservationStatusBadge } from '../components/Badges';

const PHONE_PREFIX = '+963 ';
const PHONE_PATTERN = /^\+963\d{9}$/;

/** Strip spaces, dashes and parentheses so "+963 9XX XXX XXX" becomes "+9639XXXXXXX". */
function normalizePhone(value: string): string {
  return value.replace(/[\s\-()]/g, '');
}

/** Keep the input prefixed with "+963 " while allowing the user to edit the remaining digits. */
function enforceSyrianPrefix(value: string): string {
  const digits = value.replace(/\D/g, '');
  const localDigits = digits.startsWith('963') ? digits.slice(3) : digits;
  return `${PHONE_PREFIX}${localDigits.slice(0, 9)}`;
}
const RESERVATION_FIELDS = [
  'table_id',
  'customer_name',
  'customer_phone',
  'party_size',
  'reserved_for',
  'notes',
] as const;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function toDateTimeLocalValue(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** Next 30-minute slot at least one hour from now, formatted for datetime-local. */
function defaultReservationSlot(): string {
  const date = new Date();
  date.setSeconds(0, 0);
  date.setMinutes(date.getMinutes() + 60);
  const remainder = date.getMinutes() % 30;
  if (remainder !== 0) {
    date.setMinutes(date.getMinutes() + (30 - remainder));
  }
  return toDateTimeLocalValue(date);
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs font-semibold text-rose-600">{message}</p>;
}

export function ReservePage() {
  const { t, lang, toggleLang } = useLanguage();
  const apiError = useApiError();

  const [slot, setSlot] = useState<string>(() => defaultReservationSlot());
  const [partySize, setPartySize] = useState<string>('2');
  const [refreshTick, setRefreshTick] = useState(0);

  const [tables, setTables] = useState<PublicTable[]>([]);
  const [tablesLoading, setTablesLoading] = useState(true);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const [durationMinutes, setDurationMinutes] = useState(90);
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState(PHONE_PREFIX);
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<Reservation | null>(null);

  const minSlot = useMemo(() => toDateTimeLocalValue(new Date()), []);

  const slotDate = useMemo(() => {
    if (!slot) return null;
    const parsed = new Date(slot);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }, [slot]);

  const isSlotFuture = slotDate !== null && slotDate.getTime() > Date.now();
  const isPartySizeValid =
    /^\d+$/.test(partySize.trim()) && Number(partySize) >= 1 && Number(partySize) <= 100;
  const parsedPartySize = isPartySizeValid ? Number(partySize) : null;

  const slotIssue = !slot || slotDate === null
    ? t('reserve.errors.slotRequired')
    : !isSlotFuture
      ? t('reserve.errors.slotPast')
      : parsedPartySize === null
        ? t('reserve.errors.partySizeInvalid')
        : null;

  // Fetch table availability for the chosen slot and party size (debounced).
  useEffect(() => {
    if (slotDate === null || !isSlotFuture || parsedPartySize === null) {
      setTables([]);
      setTablesLoading(false);
      setTablesError(null);
      return;
    }

    let cancelled = false;
    setTablesLoading(true);
    setTablesError(null);

    const timer = window.setTimeout(() => {
      const load = async () => {
        try {
          const response = await api.get<PublicTablesResponse>('/public/tables', {
            params: {
              reserved_for: slotDate.toISOString(),
              party_size: parsedPartySize,
            },
          });
          if (cancelled) return;
          setTables(response.data.data);
          setDurationMinutes(response.data.meta?.duration_minutes ?? 90);
          setTablesError(null);
        } catch (error) {
          if (cancelled) return;
          setTables([]);
          setTablesError(apiError(error, 'reserve.tablesLoadFailed'));
        } finally {
          if (!cancelled) setTablesLoading(false);
        }
      };
      void load();
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [slotDate, isSlotFuture, parsedPartySize, refreshTick, apiError]);

  // Clear the selected table if it is no longer offered after a refresh.
  useEffect(() => {
    if (selectedTableId === null || tablesLoading) return;
    const selected = tables.find((table) => table.id === selectedTableId);
    if (!selected || !selected.is_available) {
      setSelectedTableId(null);
    }
  }, [tables, tablesLoading, selectedTableId]);

  const availableTables = useMemo(() => tables.filter((table) => table.is_available), [tables]);
  const selectedTable = useMemo(
    () =>
      selectedTableId === null
        ? null
        : availableTables.find((table) => table.id === selectedTableId) ?? null,
    [availableTables, selectedTableId],
  );

  const clearFieldError = useCallback((field: string) => {
    setFieldErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }, []);

  const handleSlotChange = (value: string) => {
    setSlot(value);
    setSelectedTableId(null);
    clearFieldError('reserved_for');
    clearFieldError('table_id');
    setSubmitError(null);
  };

  const handlePartySizeChange = (value: string) => {
    setPartySize(value);
    setSelectedTableId(null);
    clearFieldError('party_size');
    clearFieldError('table_id');
    setSubmitError(null);
  };

  const selectTable = (tableId: number) => {
    setSelectedTableId(tableId);
    clearFieldError('table_id');
    setSubmitError(null);
  };

  const validate = (): Record<string, string> => {
    const errors: Record<string, string> = {};

    if (name.trim().length === 0) {
      errors.customer_name = t('reserve.errors.nameRequired');
    }
    const normalizedPhone = normalizePhone(phone);
    if (normalizedPhone.length === 0 || normalizedPhone === '+963') {
      errors.customer_phone = t('reserve.errors.phoneRequired');
    } else if (!PHONE_PATTERN.test(normalizedPhone)) {
      errors.customer_phone = t('reserve.errors.phoneInvalid');
    }
    if (slotDate === null) {
      errors.reserved_for = t('reserve.errors.slotRequired');
    } else if (slotDate.getTime() <= Date.now()) {
      errors.reserved_for = t('reserve.errors.slotPast');
    }
    if (parsedPartySize === null) {
      errors.party_size = t('reserve.errors.partySizeInvalid');
    }
    if (selectedTableId === null) {
      errors.table_id = t('reserve.errors.tableRequired');
    }

    return errors;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);

    const errors = validate();
    setFieldErrors(errors);
    if (
      Object.keys(errors).length > 0 ||
      selectedTableId === null ||
      slotDate === null ||
      parsedPartySize === null
    ) {
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.post<LaravelResource<Reservation>>('/public/reservations', {
        table_id: selectedTableId,
        customer_name: name.trim(),
        customer_phone: normalizePhone(phone),
        party_size: parsedPartySize,
        reserved_for: slotDate.toISOString(),
        notes: notes.trim() === '' ? null : notes.trim(),
      });
      setCreated(response.data.data);
      setFieldErrors({});
    } catch (error) {
      const parsed = parseApiError(error);
      const mapped: Record<string, string> = {};
      for (const field of RESERVATION_FIELDS) {
        const message = firstFieldError(parsed, field);
        if (message) {
          mapped[field] =
            field === 'customer_phone' ? t('reserve.errors.phoneInvalid') : message;
        }
      }
      setFieldErrors(mapped);

      if (parsed.status === 429) {
        setSubmitError(t('errors.tooMany'));
      } else if (parsed.isNetwork) {
        setSubmitError(t('errors.network'));
      } else if (Object.keys(mapped).length > 0) {
        setSubmitError(t('errors.validation'));
      } else {
        setSubmitError(apiError(error, 'reserve.errors.submitFailed'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const startNewReservation = () => {
    setCreated(null);
    setName('');
    setPhone(PHONE_PREFIX);
    setNotes('');
    setFieldErrors({});
    setSubmitError(null);
    setSelectedTableId(null);
    setSlot(defaultReservationSlot());
    setPartySize('2');
    setRefreshTick((tick) => tick + 1);
  };

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/reserve" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500 text-white shadow-lg shadow-brand-900/20">
              <UtensilsCrossed className="h-5 w-5" />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-extrabold text-slate-900">
                {t('common.appName')}
              </span>
              <span className="block text-[11px] font-semibold text-brand-600">
                {t('reserve.publicBadge')}
              </span>
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLang}
              className="btn-secondary btn-sm"
              title={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
            >
              <Languages className="h-4 w-4" />
              <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-6 text-center sm:mb-8">
          <span className="badge bg-brand-50 text-brand-700">
            <CalendarCheck className="h-3.5 w-3.5" />
            {t('reserve.publicBadge')}
          </span>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            {t('reserve.title')}
          </h1>
          <p className="mx-auto mt-2 max-w-2xl text-sm leading-7 text-slate-500 sm:text-base">
            {t('reserve.subtitle')}
          </p>
        </div>

        {created ? (
          <section className="card mx-auto max-w-2xl overflow-hidden">
            <div className="border-b border-emerald-100 bg-emerald-50 px-6 py-8 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h2 className="mt-4 text-2xl font-extrabold text-slate-900">
                {t('reserve.successTitle')}
              </h2>
              <p className="mt-1 text-sm text-slate-600">{t('reserve.successHint')}</p>
              <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-4 py-1.5 text-sm font-bold text-amber-800">
                <Clock className="h-4 w-4" />
                {t('reserve.pendingNotice')}
              </div>
              <div className="mt-2 flex items-center justify-center gap-2">
                <ReservationStatusBadge status={created.status} />
              </div>
            </div>

            <div className="p-6">
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    {t('reserve.reference')}
                  </dt>
                  <dd className="mt-0.5 text-sm font-extrabold text-slate-900">#{created.id}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    {t('reserve.table')}
                  </dt>
                  <dd className="mt-0.5 text-sm font-extrabold text-slate-900">
                    {created.table
                      ? t('reserve.tableLabel', { table: created.table.table_number })
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    {t('reserve.dateTime')}
                  </dt>
                  <dd className="mt-0.5 text-sm font-extrabold text-slate-900">
                    {formatDateTime(created.reserved_for, lang)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    {t('reserve.party')}
                  </dt>
                  <dd className="mt-0.5 text-sm font-extrabold text-slate-900">
                    {t('reserve.guests', { count: created.party_size })}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    {t('reserve.name')}
                  </dt>
                  <dd className="mt-0.5 text-sm font-extrabold text-slate-900">
                    {created.customer_name}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    {t('reserve.phone')}
                  </dt>
                  <dd className="mt-0.5 text-sm font-extrabold text-slate-900" dir="ltr">
                    {created.customer_phone}
                  </dd>
                </div>
                {created.notes ? (
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                      {t('reserve.notes')}
                    </dt>
                    <dd className="mt-0.5 whitespace-pre-line text-sm font-semibold text-slate-700">
                      {created.notes}
                    </dd>
                  </div>
                ) : null}
              </dl>

              <button
                type="button"
                className="btn-primary mt-6 w-full py-2.5"
                onClick={startNewReservation}
              >
                <CalendarPlus className="h-4 w-4" />
                {t('reserve.newReservation')}
              </button>
            </div>
          </section>
        ) : (
          <div className="grid gap-5 lg:grid-cols-5">
            <div className="space-y-5 lg:col-span-3">
              <section className="card p-5">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-100 text-xs font-extrabold text-brand-700">
                    1
                  </span>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {t('reserve.stepTime')}
                  </h2>
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reserve-slot" className="label">
                      {t('reserve.slotLabel')}
                    </label>
                    <input
                      id="reserve-slot"
                      type="datetime-local"
                      value={slot}
                      min={minSlot}
                      onChange={(event) => handleSlotChange(event.target.value)}
                      className="input"
                      required
                    />
                    <FieldError message={fieldErrors.reserved_for} />
                  </div>

                  <div>
                    <label htmlFor="reserve-party-size" className="label">
                      {t('reserve.partySize')}
                    </label>
                    <input
                      id="reserve-party-size"
                      type="number"
                      min={1}
                      max={100}
                      step={1}
                      inputMode="numeric"
                      value={partySize}
                      onChange={(event) => handlePartySizeChange(event.target.value)}
                      className="input"
                      required
                    />
                    <p className="mt-1 text-[11px] font-medium text-slate-400">
                      {t('reserve.partySizeHint')}
                    </p>
                    <FieldError message={fieldErrors.party_size} />
                  </div>
                </div>

                <p className="mt-3 flex items-start gap-1.5 text-xs leading-5 text-slate-500">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>{t('reserve.durationHint', { minutes: durationMinutes })}</span>
                </p>
              </section>

              <section className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-extrabold text-brand-700">
                      2
                    </span>
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        {t('reserve.tablesTitle')}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">{t('reserve.tablesHint')}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {!tablesLoading && !tablesError && slotIssue === null && tables.length > 0 ? (
                      <span className="badge bg-emerald-50 text-emerald-700">
                        {t('reserve.availableCount', { count: availableTables.length })}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="btn-secondary btn-sm px-2.5"
                      onClick={() => setRefreshTick((tick) => tick + 1)}
                      disabled={tablesLoading || slotIssue !== null}
                      title={t('reserve.refreshTables')}
                      aria-label={t('reserve.refreshTables')}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${tablesLoading ? 'animate-spin' : ''}`}
                      />
                    </button>
                  </div>
                </div>

                <div className="mt-4">
                  {slotIssue ? (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800">
                      {slotIssue}
                    </p>
                  ) : tablesLoading ? (
                    <div className="flex items-center justify-center gap-2.5 rounded-xl bg-slate-50 py-10 text-sm font-semibold text-slate-500">
                      <Spinner className="h-5 w-5 text-brand-600" />
                      {t('reserve.loadingTables')}
                    </div>
                  ) : tablesError ? (
                    <div>
                      <ErrorBanner message={tablesError} />
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => setRefreshTick((tick) => tick + 1)}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {t('common.retry')}
                      </button>
                    </div>
                  ) : tables.length === 0 ? (
                    <EmptyState
                      icon={<UtensilsCrossed className="h-6 w-6" />}
                      title={t('reserve.noTables')}
                      hint={t('reserve.noTablesHint')}
                    />
                  ) : availableTables.length === 0 ? (
                    <EmptyState
                      icon={<CalendarClock className="h-6 w-6" />}
                      title={t('reserve.noAvailableTables')}
                      hint={t('reserve.noAvailableTablesHint')}
                    />
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {availableTables.map((table) => {
                        const isSelected = table.id === selectedTableId;
                        return (
                          <button
                            key={table.id}
                            type="button"
                            onClick={() => selectTable(table.id)}
                            aria-pressed={isSelected}
                            className={`flex items-center justify-between gap-3 rounded-2xl border p-4 text-start transition ${
                              isSelected
                                ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-500/25'
                                : 'border-slate-200 bg-white hover:border-brand-300 hover:bg-brand-50/40'
                            }`}
                          >
                            <span className="flex items-center gap-3">
                              <span
                                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                                  isSelected
                                    ? 'bg-brand-500 text-white'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                <UtensilsCrossed className="h-5 w-5" />
                              </span>
                              <span>
                                <span className="block text-sm font-extrabold text-slate-900">
                                  {t('reserve.tableLabel', { table: table.table_number })}
                                </span>
                                <span className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-slate-500">
                                  <Users className="h-3.5 w-3.5" />
                                  {table.capacity} {t('reserve.seats')}
                                </span>
                              </span>
                            </span>
                            {isSelected ? (
                              <CheckCircle2 className="h-5 w-5 shrink-0 text-brand-600" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <FieldError message={fieldErrors.table_id} />
                </div>
              </section>
            </div>

            <div className="lg:col-span-2">
              <form
                onSubmit={(event) => void handleSubmit(event)}
                className="card p-5 lg:sticky lg:top-24"
                noValidate
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-100 text-xs font-extrabold text-brand-700">
                    3
                  </span>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {t('reserve.detailsTitle')}
                  </h2>
                </div>

                <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  {selectedTable && slotDate ? (
                    <>
                      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                        {t('reserve.selectedTable')}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                          <UtensilsCrossed className="h-4 w-4 text-brand-600" />
                          {t('reserve.tableLabel', { table: selectedTable.table_number })}
                        </span>
                        <span className="badge bg-white text-slate-600">
                          {selectedTable.capacity} {t('reserve.seats')}
                        </span>
                      </div>
                      <div className="mt-2 space-y-1 text-xs font-semibold text-slate-600">
                        <p className="flex items-center gap-1.5">
                          <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                          {formatDateTime(slotDate.toISOString(), lang)}
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 text-slate-400" />
                          {t('reserve.guests', { count: parsedPartySize ?? 0 })}
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="flex items-start gap-2.5 text-slate-500">
                      <CalendarCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                      <div>
                        <p className="text-xs font-bold text-slate-700">
                          {t('reserve.noTableSelected')}
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                          {t('reserve.noTableSelectedHint')}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {submitError ? (
                  <div className="mt-4">
                    <ErrorBanner message={submitError} />
                  </div>
                ) : null}

                <div className="mt-4 space-y-4">
                  <div>
                    <label htmlFor="reserve-name" className="label">
                      {t('reserve.name')}
                    </label>
                    <div className="relative">
                      <UserRound className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="reserve-name"
                        type="text"
                        value={name}
                        onChange={(event) => {
                          setName(event.target.value);
                          clearFieldError('customer_name');
                        }}
                        placeholder={t('reserve.namePlaceholder')}
                        className="input ps-9"
                        autoComplete="name"
                        maxLength={120}
                        required
                      />
                    </div>
                    <FieldError message={fieldErrors.customer_name} />
                  </div>

                  <div>
                    <label htmlFor="reserve-phone" className="label">
                      {t('reserve.phone')}
                    </label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="reserve-phone"
                        type="tel"
                        value={phone}
                        onChange={(event) => {
                          setPhone(enforceSyrianPrefix(event.target.value));
                          clearFieldError('customer_phone');
                        }}
                        onFocus={(event) => {
                          if (!event.target.value.startsWith(PHONE_PREFIX)) {
                            setPhone(e => enforceSyrianPrefix(e));
                          }
                        }}
                        placeholder={t('reserve.phonePlaceholder')}
                        className="input px-9"
                        dir="ltr"
                        inputMode="tel"
                        autoComplete="tel"
                        maxLength={PHONE_PREFIX.length + 12}
                        required
                      />
                    </div>
                    <p className="mt-1 text-[11px] font-medium text-slate-400">
                      {t('reserve.phoneHint')}
                    </p>
                    <FieldError message={fieldErrors.customer_phone} />
                  </div>

                  <div>
                    <label htmlFor="reserve-notes" className="label">
                      {t('reserve.notes')}{' '}
                      <span className="font-normal text-slate-400">
                        ({t('common.optional')})
                      </span>
                    </label>
                    <textarea
                      id="reserve-notes"
                      value={notes}
                      onChange={(event) => {
                        setNotes(event.target.value);
                        clearFieldError('notes');
                      }}
                      placeholder={t('reserve.notesPlaceholder')}
                      className="input min-h-[88px] resize-y"
                      rows={3}
                      maxLength={1000}
                    />
                    <FieldError message={fieldErrors.notes} />
                  </div>
                </div>

                <button type="submit" className="btn-primary mt-5 w-full py-2.5" disabled={submitting}>
                  {submitting ? <Spinner className="h-4 w-4" /> : <CalendarPlus className="h-4 w-4" />}
                  {submitting ? t('reserve.submitting') : t('reserve.submit')}
                </button>

                <p className="mt-3 flex items-start justify-center gap-1.5 text-center text-[11px] font-medium text-slate-400">
                  <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {t('reserve.privacyNote')}
                </p>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

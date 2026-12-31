import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, RefreshCw, Trash2, Users, UtensilsCrossed } from 'lucide-react';
import { api } from '../../lib/api';
import { firstFieldError, parseApiError } from '../../lib/apiError';
import { useApiError } from '../../hooks/useApiError';
import { useLanguage } from '../../i18n/LanguageContext';
import { useToast } from '../../components/Toast';
import { TABLE_STATUSES, tableStatusKey } from '../../lib/format';
import type {
  LaravelCollection,
  LaravelResource,
  RestaurantTable,
  TableStatus,
} from '../../types/api';
import { EmptyState, ErrorBanner, PageHeader, Spinner } from '../../components/ui';
import { ConfirmDialog, Modal } from '../../components/Modal';
import { TableStatusBadge } from '../../components/Badges';

interface TableFormState {
  tableNumber: string;
  capacity: string;
  status: TableStatus;
}

interface TableFieldErrors {
  table_number?: string;
  capacity?: string;
  status?: string;
}

const emptyForm: TableFormState = { tableNumber: '', capacity: '4', status: 'available' };

const dotColors: Record<TableStatus, string> = {
  available: 'bg-emerald-500',
  occupied: 'bg-rose-500',
  reserved: 'bg-amber-500',
};

const cardAccents: Record<TableStatus, string> = {
  available: 'border-t-emerald-400',
  occupied: 'border-t-rose-400',
  reserved: 'border-t-amber-400',
};

export function TablesPage() {
  const { t } = useLanguage();
  const apiError = useApiError();
  const { showToast } = useToast();

  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | TableStatus>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RestaurantTable | null>(null);
  const [form, setForm] = useState<TableFormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<TableFieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<RestaurantTable | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<number | null>(null);

  const fetchTables = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      try {
        const response = await api.get<LaravelCollection<RestaurantTable>>('/tables');
        setTables(response.data.data);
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
    void fetchTables();
  }, [fetchTables]);

  const counts = useMemo(() => {
    const result: Record<'all' | TableStatus, number> = {
      all: tables.length,
      available: 0,
      occupied: 0,
      reserved: 0,
    };
    for (const table of tables) result[table.status] += 1;
    return result;
  }, [tables]);

  const filteredTables = useMemo(
    () => (statusFilter === 'all' ? tables : tables.filter((table) => table.status === statusFilter)),
    [tables, statusFilter],
  );

  const openCreateModal = () => {
    setEditing(null);
    setForm(emptyForm);
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (table: RestaurantTable) => {
    setEditing(table);
    setForm({
      tableNumber: table.table_number,
      capacity: String(table.capacity),
      status: table.status,
    });
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (submitting) return;
    setModalOpen(false);
    setEditing(null);
    setFieldErrors({});
    setFormError(null);
  };

  const validateForm = (): boolean => {
    const errors: TableFieldErrors = {};
    if (form.tableNumber.trim() === '') {
      errors.table_number = t('tables.numberRequired');
    }
    const capacity = Number(form.capacity);
    if (
      form.capacity.trim() === '' ||
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      capacity > 100
    ) {
      errors.capacity = t('tables.capacityInvalid');
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      const payload = {
        table_number: form.tableNumber.trim(),
        capacity: Number(form.capacity),
        status: form.status,
      };
      if (editing) {
        await api.patch<LaravelResource<RestaurantTable>>(`/tables/${editing.id}`, payload);
        showToast(t('tables.updated'), 'success');
      } else {
        await api.post<LaravelResource<RestaurantTable>>('/tables', payload);
        showToast(t('tables.created'), 'success');
      }
      setModalOpen(false);
      setEditing(null);
      await fetchTables(true);
    } catch (error) {
      const parsed = parseApiError(error);
      setFormError(apiError(error, 'tables.saveFailed'));
      setFieldErrors({
        table_number: firstFieldError(parsed, 'table_number') ?? undefined,
        capacity: firstFieldError(parsed, 'capacity') ?? undefined,
        status: firstFieldError(parsed, 'status') ?? undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (table: RestaurantTable, nextStatus: TableStatus) => {
    if (nextStatus === table.status || updatingStatusId !== null) return;
    setUpdatingStatusId(table.id);
    try {
      const response = await api.patch<LaravelResource<RestaurantTable>>(
        `/tables/${table.id}/status`,
        { status: nextStatus },
      );
      const updated = response.data.data;
      setTables((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      showToast(t('tables.statusUpdated'), 'success');
    } catch (error) {
      showToast(apiError(error, 'tables.statusFailed'), 'error');
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.delete(`/tables/${deleteTarget.id}`);
      showToast(t('tables.deleted'), 'success');
      setDeleteTarget(null);
      await fetchTables(true);
    } catch (error) {
      showToast(apiError(error, 'tables.deleteFailed'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        title={t('tables.title')}
        subtitle={t('tables.subtitle')}
        actions={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void fetchTables(true)}
              disabled={refreshing || loading}
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </button>
            <button type="button" className="btn-primary" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              {t('tables.add')}
            </button>
          </>
        }
      />

      {loadError ? (
        <>
          <ErrorBanner message={loadError} />
          <button type="button" className="btn-secondary" onClick={() => void fetchTables()}>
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
          <div className="card mb-4 flex flex-wrap items-center gap-2 p-3">
            <span className="me-1 text-xs font-bold text-slate-500">{t('tables.filterStatus')}:</span>
            {(['all', ...TABLE_STATUSES] as const).map((status) => {
              const active = statusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {status !== 'all' ? (
                    <span className={`h-2 w-2 rounded-full ${dotColors[status]}`} />
                  ) : null}
                  {status === 'all' ? t('tables.allStatuses') : t(tableStatusKey(status))}
                  <span
                    className={`rounded-full px-1.5 text-[10px] ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-slate-500'
                    }`}
                  >
                    {counts[status]}
                  </span>
                </button>
              );
            })}
          </div>

          {tables.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<UtensilsCrossed className="h-6 w-6" />}
                title={t('tables.empty')}
                hint={t('tables.emptyHint')}
                action={
                  <button type="button" className="btn-primary" onClick={openCreateModal}>
                    <Plus className="h-4 w-4" />
                    {t('tables.add')}
                  </button>
                }
              />
            </div>
          ) : filteredTables.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<UtensilsCrossed className="h-6 w-6" />}
                title={t('tables.empty')}
              />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredTables.map((table) => {
                const isUpdating = updatingStatusId === table.id;
                return (
                  <article
                    key={table.id}
                    className={`card flex flex-col border-t-4 p-4 ${cardAccents[table.status]}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-2xl font-extrabold leading-none text-slate-900">
                          {table.table_number}
                        </p>
                        <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                          <Users className="h-3.5 w-3.5" />
                          {table.capacity} {t('tables.seats')}
                        </p>
                      </div>
                      <TableStatusBadge status={table.status} />
                    </div>

                    <div className="mt-4">
                      <label
                        htmlFor={`table-status-${table.id}`}
                        className="mb-1 block text-[11px] font-bold text-slate-400"
                      >
                        {t('tables.changeStatus')}
                      </label>
                      <div className="flex items-center gap-2">
                        <select
                          id={`table-status-${table.id}`}
                          value={table.status}
                          onChange={(event) =>
                            void handleStatusChange(table, event.target.value as TableStatus)
                          }
                          disabled={updatingStatusId !== null}
                          className="input py-1.5 text-xs"
                        >
                          {TABLE_STATUSES.map((status) => (
                            <option key={status} value={status}>
                              {t(tableStatusKey(status))}
                            </option>
                          ))}
                        </select>
                        {isUpdating ? <Spinner className="h-4 w-4 shrink-0 text-brand-600" /> : null}
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-end gap-1 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => openEditModal(table)}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-brand-50 hover:text-brand-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        {t('common.edit')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(table)}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t('common.delete')}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      <Modal
        open={modalOpen}
        title={editing ? t('tables.edit') : t('tables.add')}
        onClose={closeModal}
        size="md"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={closeModal} disabled={submitting}>
              {t('common.cancel')}
            </button>
            <button type="submit" form="table-form" className="btn-primary" disabled={submitting}>
              {submitting ? <Spinner className="h-4 w-4" /> : null}
              {submitting ? t('common.saving') : t('common.save')}
            </button>
          </>
        }
      >
        <form id="table-form" onSubmit={(event) => void handleSubmit(event)} className="space-y-4" noValidate>
          {formError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {formError}
            </div>
          ) : null}

          <div>
            <label htmlFor="table-number" className="label">
              {t('tables.number')}
            </label>
            <input
              id="table-number"
              type="text"
              value={form.tableNumber}
              onChange={(event) =>
                setForm((current) => ({ ...current, tableNumber: event.target.value }))
              }
              placeholder={t('tables.numberPlaceholder')}
              maxLength={50}
              className={`input ${fieldErrors.table_number ? 'border-rose-400' : ''}`}
              autoFocus
            />
            {fieldErrors.table_number ? (
              <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.table_number}</p>
            ) : null}
          </div>

          <div>
            <label htmlFor="table-capacity" className="label">
              {t('tables.capacity')}
            </label>
            <input
              id="table-capacity"
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              step={1}
              value={form.capacity}
              onChange={(event) =>
                setForm((current) => ({ ...current, capacity: event.target.value }))
              }
              dir="ltr"
              className={`input text-end ${fieldErrors.capacity ? 'border-rose-400' : ''}`}
            />
            <p className="mt-1 text-xs text-slate-400">{t('tables.capacityHint')}</p>
            {fieldErrors.capacity ? (
              <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.capacity}</p>
            ) : null}
          </div>

          <div>
            <label htmlFor="table-modal-status" className="label">
              {t('tables.status')}
            </label>
            <select
              id="table-modal-status"
              value={form.status}
              onChange={(event) =>
                setForm((current) => ({ ...current, status: event.target.value as TableStatus }))
              }
              className={`input ${fieldErrors.status ? 'border-rose-400' : ''}`}
            >
              {TABLE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {t(tableStatusKey(status))}
                </option>
              ))}
            </select>
            {fieldErrors.status ? (
              <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.status}</p>
            ) : null}
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('tables.deleteTitle')}
        message={t('tables.deleteConfirm', { name: deleteTarget?.table_number ?? '' })}
        confirmLabel={t('common.delete')}
        loading={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}

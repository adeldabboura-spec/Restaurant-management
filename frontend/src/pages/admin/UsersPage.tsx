import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  RefreshCw,
  Trash2,
  UserCheck,
  UserPlus,
  UserRound,
  UserX,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api';
import { firstFieldError, parseApiError } from '../../lib/apiError';
import { useApiError } from '../../hooks/useApiError';
import { useLanguage } from '../../i18n/LanguageContext';
import { useToast } from '../../components/Toast';
import { useAuth } from '../../auth/AuthContext';
import { USER_ROLES, formatDateTime, roleKey } from '../../lib/format';
import type { LaravelCollection, LaravelResource, User, UserRole } from '../../types/api';
import { EmptyState, ErrorBanner, PageHeader, Spinner } from '../../components/ui';
import { ConfirmDialog, Modal } from '../../components/Modal';

interface UserFormState {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  isActive: boolean;
}

interface UserFieldErrors {
  name?: string;
  email?: string;
  password?: string;
  role?: string;
}

const emptyForm: UserFormState = {
  name: '',
  email: '',
  password: '',
  role: 'cashier',
  isActive: true,
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const roleBadgeClasses: Record<UserRole, string> = {
  admin: 'bg-violet-100 text-violet-800',
  cashier: 'bg-brand-100 text-brand-800',
  kitchen: 'bg-sky-100 text-sky-800',
};

function initialsOf(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function UsersPage() {
  const { t, lang } = useLanguage();
  const apiError = useApiError();
  const { showToast } = useToast();
  const { user: currentUser } = useAuth();

  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<UserFormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<UserFieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<number | null>(null);

  const fetchUsers = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      try {
        const response = await api.get<LaravelCollection<User>>('/users');
        setUsers(response.data.data);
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
    void fetchUsers();
  }, [fetchUsers]);

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users.filter((user) => {
      if (roleFilter !== 'all' && user.role !== roleFilter) return false;
      if (statusFilter === 'active' && !user.is_active) return false;
      if (statusFilter === 'inactive' && user.is_active) return false;
      if (!query) return true;
      return (
        user.name.toLowerCase().includes(query) || user.email.toLowerCase().includes(query)
      );
    });
  }, [users, search, roleFilter, statusFilter]);

  const openCreateModal = () => {
    setForm(emptyForm);
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (submitting) return;
    setModalOpen(false);
    setFieldErrors({});
    setFormError(null);
  };

  const validateForm = (): boolean => {
    const errors: UserFieldErrors = {};
    if (form.name.trim() === '') {
      errors.name = t('staff.nameRequired');
    }
    if (!EMAIL_PATTERN.test(form.email.trim())) {
      errors.email = t('staff.emailRequired');
    }
    if (form.password.length < 8) {
      errors.password = t('staff.passwordRequired');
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
      await api.post<LaravelResource<User>>('/users', {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role: form.role,
        is_active: form.isActive,
      });
      showToast(t('staff.created'), 'success');
      setModalOpen(false);
      setForm(emptyForm);
      await fetchUsers(true);
    } catch (error) {
      const parsed = parseApiError(error);
      setFormError(apiError(error, 'staff.createFailed'));
      setFieldErrors({
        name: firstFieldError(parsed, 'name') ?? undefined,
        email: firstFieldError(parsed, 'email') ?? undefined,
        password: firstFieldError(parsed, 'password') ?? undefined,
        role: firstFieldError(parsed, 'role') ?? undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (user: User) => {
    if (user.id === currentUser?.id) {
      showToast(t('staff.selfDeactivateBlocked'), 'warning');
      return;
    }
    if (updatingStatusId !== null) return;
    setUpdatingStatusId(user.id);
    try {
      const response = await api.patch<LaravelResource<User>>(`/users/${user.id}/status`, {
        is_active: !user.is_active,
      });
      const updated = response.data.data;
      setUsers((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      showToast(t('staff.statusUpdated'), 'success');
    } catch (error) {
      showToast(apiError(error, 'staff.statusFailed'), 'error');
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.delete(`/users/${deleteTarget.id}`);
      showToast(t('staff.deleted'), 'success');
      setDeleteTarget(null);
      await fetchUsers(true);
    } catch (error) {
      showToast(apiError(error, 'staff.deleteFailed'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        title={t('staff.title')}
        subtitle={t('staff.subtitle')}
        actions={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void fetchUsers(true)}
              disabled={refreshing || loading}
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </button>
            <button type="button" className="btn-primary" onClick={openCreateModal}>
              <UserPlus className="h-4 w-4" />
              {t('staff.add')}
            </button>
          </>
        }
      />

      {loadError ? (
        <>
          <ErrorBanner message={loadError} />
          <button type="button" className="btn-secondary" onClick={() => void fetchUsers()}>
            {t('common.retry')}
          </button>
        </>
      ) : (
        <>
          <div className="card mb-4 grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_170px_170px]">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('staff.searchPlaceholder')}
              className="input"
              aria-label={t('staff.searchPlaceholder')}
            />
            <select
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value as 'all' | UserRole)}
              className="input"
              aria-label={t('staff.role')}
            >
              <option value="all">{t('staff.allRoles')}</option>
              {USER_ROLES.map((role) => (
                <option key={role} value={role}>
                  {t(roleKey(role))}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as 'all' | 'active' | 'inactive')
              }
              className="input"
              aria-label={t('common.status')}
            >
              <option value="all">{t('staff.allStatuses')}</option>
              <option value="active">{t('staff.activeOnly')}</option>
              <option value="inactive">{t('staff.inactiveOnly')}</option>
            </select>
          </div>

          {loading ? (
            <div className="card flex items-center justify-center gap-3 py-16 text-slate-500">
              <Spinner className="h-6 w-6 text-brand-600" />
              <span className="text-sm font-semibold">{t('common.loading')}</span>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<Users className="h-6 w-6" />}
                title={t('staff.empty')}
                hint={t('staff.emptyHint')}
                action={
                  <button type="button" className="btn-primary" onClick={openCreateModal}>
                    <UserPlus className="h-4 w-4" />
                    {t('staff.add')}
                  </button>
                }
              />
            </div>
          ) : (
            <div className="table-shell">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-slate-50 text-xs font-bold text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-start">{t('staff.name')}</th>
                    <th className="px-4 py-3 text-start">{t('common.role')}</th>
                    <th className="px-4 py-3 text-start">{t('common.status')}</th>
                    <th className="px-4 py-3 text-start">{t('staff.createdAt')}</th>
                    <th className="px-4 py-3 text-end">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((user) => {
                    const isSelf = user.id === currentUser?.id;
                    const isUpdating = updatingStatusId === user.id;
                    return (
                      <tr key={user.id} className="transition hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${
                                user.is_active
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-slate-200 text-slate-500'
                              }`}
                            >
                              {initialsOf(user.name) || <UserRound className="h-4 w-4" />}
                            </div>
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 truncate font-bold text-slate-900">
                                {user.name}
                                {isSelf ? (
                                  <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-extrabold text-brand-700">
                                    {t('staff.you')}
                                  </span>
                                ) : null}
                              </p>
                              <p className="truncate text-xs text-slate-500" dir="ltr">
                                {user.email}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`badge ${roleBadgeClasses[user.role]}`}>
                            {t(roleKey(user.role))}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`badge ${
                              user.is_active
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                user.is_active ? 'bg-emerald-500' : 'bg-slate-400'
                              }`}
                            />
                            {user.is_active ? t('common.active') : t('common.inactive')}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                          {formatDateTime(user.created_at, lang)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleToggleStatus(user)}
                              disabled={isSelf || isUpdating || updatingStatusId !== null}
                              title={
                                isSelf
                                  ? t('staff.selfDeactivateBlocked')
                                  : user.is_active
                                    ? t('staff.deactivate')
                                    : t('staff.activate')
                              }
                              className={`btn-secondary btn-sm ${
                                user.is_active
                                  ? 'text-rose-600 hover:bg-rose-50'
                                  : 'text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              {isUpdating ? (
                                <Spinner className="h-3.5 w-3.5" />
                              ) : user.is_active ? (
                                <UserX className="h-3.5 w-3.5" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5" />
                              )}
                              {user.is_active ? t('staff.deactivate') : t('staff.activate')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(user)}
                              disabled={isSelf}
                              title={
                                isSelf ? t('staff.selfDeleteBlocked') : t('common.delete')
                              }
                              aria-label={t('common.delete')}
                              className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <Modal
        open={modalOpen}
        title={t('staff.add')}
        onClose={closeModal}
        size="md"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={closeModal} disabled={submitting}>
              {t('common.cancel')}
            </button>
            <button type="submit" form="staff-form" className="btn-primary" disabled={submitting}>
              {submitting ? <Spinner className="h-4 w-4" /> : null}
              {submitting ? t('common.saving') : t('common.save')}
            </button>
          </>
        }
      >
        <form id="staff-form" onSubmit={(event) => void handleSubmit(event)} className="space-y-4" noValidate>
          {formError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {formError}
            </div>
          ) : null}

          <div>
            <label htmlFor="staff-name" className="label">
              {t('staff.name')}
            </label>
            <input
              id="staff-name"
              type="text"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              placeholder={t('staff.namePlaceholder')}
              maxLength={255}
              className={`input ${fieldErrors.name ? 'border-rose-400' : ''}`}
              autoFocus
            />
            {fieldErrors.name ? (
              <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.name}</p>
            ) : null}
          </div>

          <div>
            <label htmlFor="staff-email" className="label">
              {t('staff.email')}
            </label>
            <input
              id="staff-email"
              type="email"
              value={form.email}
              onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              placeholder={t('staff.emailPlaceholder')}
              autoComplete="off"
              dir="ltr"
              className={`input ${fieldErrors.email ? 'border-rose-400' : ''}`}
            />
            {fieldErrors.email ? (
              <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.email}</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="staff-password" className="label">
                {t('staff.password')}
              </label>
              <input
                id="staff-password"
                type="password"
                value={form.password}
                onChange={(event) =>
                  setForm((current) => ({ ...current, password: event.target.value }))
                }
                placeholder={t('staff.passwordPlaceholder')}
                autoComplete="new-password"
                dir="ltr"
                className={`input ${fieldErrors.password ? 'border-rose-400' : ''}`}
              />
              <p className="mt-1 text-xs text-slate-400">{t('staff.passwordHint')}</p>
              {fieldErrors.password ? (
                <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.password}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="staff-role" className="label">
                {t('staff.role')}
              </label>
              <select
                id="staff-role"
                value={form.role}
                onChange={(event) =>
                  setForm((current) => ({ ...current, role: event.target.value as UserRole }))
                }
                className={`input ${fieldErrors.role ? 'border-rose-400' : ''}`}
              >
                {USER_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {t(roleKey(role))}
                  </option>
                ))}
              </select>
              {fieldErrors.role ? (
                <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.role}</p>
              ) : null}
            </div>
          </div>

          <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div>
              <p className="text-sm font-bold text-slate-800">{t('staff.active')}</p>
              <p className="mt-0.5 text-xs text-slate-500">{t('staff.activeHint')}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.isActive}
              aria-label={t('staff.active')}
              onClick={() => setForm((current) => ({ ...current, isActive: !current.isActive }))}
              className={`mt-0.5 flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${
                form.isActive ? 'justify-end bg-emerald-500' : 'justify-start bg-slate-300'
              }`}
            >
              <span className="h-5 w-5 rounded-full bg-white shadow" />
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('staff.deleteTitle')}
        message={t('staff.deleteConfirm', { name: deleteTarget?.name ?? '' })}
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

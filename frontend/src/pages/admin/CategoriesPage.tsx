import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  RefreshCw,
  Tags,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import { firstFieldError, parseApiError } from '../../lib/apiError';
import { useApiError } from '../../hooks/useApiError';
import { useLanguage } from '../../i18n/LanguageContext';
import { useToast } from '../../components/Toast';
import type { Category, LaravelCollection, LaravelResource } from '../../types/api';
import { EmptyState, ErrorBanner, PageHeader, Spinner } from '../../components/ui';
import { ConfirmDialog, Modal } from '../../components/Modal';

interface CategoryFormState {
  name: string;
  sortOrder: string;
  isActive: boolean;
}

const emptyForm: CategoryFormState = { name: '', sortOrder: '1', isActive: true };

export function CategoriesPage() {
  const { t } = useLanguage();
  const apiError = useApiError();
  const { showToast } = useToast();

  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [form, setForm] = useState<CategoryFormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; sortOrder?: string }>({});
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [reordering, setReordering] = useState(false);

  const fetchCategories = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      try {
        const response = await api.get<LaravelCollection<Category>>('/categories');
        setCategories(response.data.data);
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
    void fetchCategories();
  }, [fetchCategories]);

  const openCreateModal = () => {
    const maxSort = categories.reduce((max, category) => Math.max(max, category.sort_order), 0);
    setEditing(null);
    setForm({ name: '', sortOrder: String(maxSort + 1), isActive: true });
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (category: Category) => {
    setEditing(category);
    setForm({
      name: category.name,
      sortOrder: String(category.sort_order),
      isActive: category.is_active,
    });
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (submitting) return;
    setModalOpen(false);
    setEditing(null);
    setFormError(null);
    setFieldErrors({});
  };

  const validateForm = (): boolean => {
    const errors: { name?: string; sortOrder?: string } = {};
    if (form.name.trim() === '') {
      errors.name = t('categories.nameRequired');
    }
    const parsedSort = Number(form.sortOrder);
    if (
      form.sortOrder.trim() === '' ||
      !Number.isInteger(parsedSort) ||
      parsedSort < 0 ||
      parsedSort > 65535
    ) {
      errors.sortOrder = t('errors.sortOrderInvalid');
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
        name: form.name.trim(),
        sort_order: Number(form.sortOrder),
        is_active: form.isActive,
      };
      if (editing) {
        await api.patch<LaravelResource<Category>>(`/categories/${editing.id}`, payload);
        showToast(t('categories.updated'), 'success');
      } else {
        await api.post<LaravelResource<Category>>('/categories', payload);
        showToast(t('categories.created'), 'success');
      }
      setModalOpen(false);
      setEditing(null);
      await fetchCategories(true);
    } catch (error) {
      const parsed = parseApiError(error);
      setFormError(apiError(error, 'categories.saveFailed'));
      setFieldErrors({
        name: firstFieldError(parsed, 'name') ?? undefined,
        sortOrder: firstFieldError(parsed, 'sort_order') ?? undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (category: Category) => {
    if (togglingId !== null) return;
    setTogglingId(category.id);
    try {
      const response = await api.patch<LaravelResource<Category>>(`/categories/${category.id}`, {
        is_active: !category.is_active,
      });
      const updated = response.data.data;
      setCategories((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      showToast(t('categories.toggled'), 'success');
    } catch (error) {
      showToast(apiError(error, 'categories.toggleFailed'), 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.delete(`/categories/${deleteTarget.id}`);
      showToast(t('categories.deleted'), 'success');
      setDeleteTarget(null);
      await fetchCategories(true);
    } catch (error) {
      showToast(apiError(error, 'categories.deleteFailed'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const moveCategory = async (index: number, direction: -1 | 1) => {
    if (reordering) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= categories.length) return;

    const reordered = [...categories];
    const [moved] = reordered.splice(index, 1);
    if (!moved) return;
    reordered.splice(targetIndex, 0, moved);

    setReordering(true);
    try {
      await Promise.all(
        reordered.map((category, position) =>
          category.sort_order === position + 1
            ? Promise.resolve()
            : api.patch(`/categories/${category.id}`, { sort_order: position + 1 }),
        ),
      );
      showToast(t('categories.reordered'), 'success');
    } catch (error) {
      showToast(apiError(error, 'categories.reorderFailed'), 'error');
    } finally {
      await fetchCategories(true);
      setReordering(false);
    }
  };

  const activeCount = categories.filter((category) => category.is_active).length;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title={t('categories.title')}
        subtitle={t('categories.subtitle')}
        actions={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void fetchCategories(true)}
              disabled={refreshing || loading}
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </button>
            <button type="button" className="btn-primary" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              {t('categories.add')}
            </button>
          </>
        }
      />

      {loadError ? (
        <>
          <ErrorBanner message={loadError} />
          <button type="button" className="btn-secondary" onClick={() => void fetchCategories()}>
            {t('common.retry')}
          </button>
        </>
      ) : loading ? (
        <div className="card flex items-center justify-center gap-3 py-16 text-slate-500">
          <Spinner className="h-6 w-6 text-brand-600" />
          <span className="text-sm font-semibold">{t('common.loading')}</span>
        </div>
      ) : categories.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Tags className="h-6 w-6" />}
            title={t('categories.empty')}
            hint={t('categories.emptyHint')}
            action={
              <button type="button" className="btn-primary" onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                {t('categories.add')}
              </button>
            }
          />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-500">
            <span>
              {t('categories.title')}: <span className="font-extrabold text-slate-700">{categories.length}</span>
            </span>
            <span>
              {t('categories.active')}: <span className="font-extrabold text-emerald-600">{activeCount}</span>
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {categories.map((category, index) => {
              const isToggling = togglingId === category.id;
              return (
                <div
                  key={category.id}
                  className="flex flex-wrap items-center gap-3 px-4 py-3 transition hover:bg-slate-50/70"
                >
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void moveCategory(index, -1)}
                      disabled={index === 0 || reordering}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30"
                      title={t('categories.moveUp')}
                      aria-label={t('categories.moveUp')}
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void moveCategory(index, 1)}
                      disabled={index === categories.length - 1 || reordering}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30"
                      title={t('categories.moveDown')}
                      aria-label={t('categories.moveDown')}
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-extrabold text-slate-900">{category.name}</p>
                    <p className="text-[11px] font-semibold text-slate-400">
                      {t('categories.sortOrder')}: {category.sort_order}
                      {typeof category.menu_items_count === 'number' ? (
                        <>
                          {' '}
                          · {t('categories.itemsCount')}: {category.menu_items_count}
                        </>
                      ) : null}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={category.is_active}
                    aria-label={t('categories.active')}
                    onClick={() => void handleToggleActive(category)}
                    disabled={isToggling}
                    className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-xs font-bold text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
                  >
                    <span
                      className={`flex h-6 w-11 items-center rounded-full p-0.5 transition ${
                        category.is_active ? 'justify-end bg-emerald-500' : 'justify-start bg-slate-300'
                      }`}
                    >
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white shadow">
                        {isToggling ? <Spinner className="h-3 w-3 text-slate-500" /> : null}
                      </span>
                    </span>
                    <span className={category.is_active ? 'text-emerald-700' : 'text-slate-400'}>
                      {category.is_active ? t('common.active') : t('common.inactive')}
                    </span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(category)}
                      className="rounded-lg p-2 text-slate-500 transition hover:bg-brand-50 hover:text-brand-700"
                      title={t('common.edit')}
                      aria-label={t('common.edit')}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(category)}
                      className="rounded-lg p-2 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                      title={t('common.delete')}
                      aria-label={t('common.delete')}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? t('categories.edit') : t('categories.add')}
        onClose={closeModal}
        size="md"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={closeModal} disabled={submitting}>
              {t('common.cancel')}
            </button>
            <button type="submit" form="category-form" className="btn-primary" disabled={submitting}>
              {submitting ? <Spinner className="h-4 w-4" /> : null}
              {submitting ? t('common.saving') : t('common.save')}
            </button>
          </>
        }
      >
        <form id="category-form" onSubmit={(event) => void handleSubmit(event)} className="space-y-4" noValidate>
          {formError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {formError}
            </div>
          ) : null}

          <div>
            <label htmlFor="category-name" className="label">
              {t('categories.name')}
            </label>
            <input
              id="category-name"
              type="text"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              placeholder={t('categories.namePlaceholder')}
              maxLength={255}
              className={`input ${fieldErrors.name ? 'border-rose-400' : ''}`}
              autoFocus
            />
            {fieldErrors.name ? (
              <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.name}</p>
            ) : null}
          </div>

          <div>
            <label htmlFor="category-sort" className="label">
              {t('categories.sortOrder')}
            </label>
            <input
              id="category-sort"
              type="number"
              inputMode="numeric"
              min={0}
              max={65535}
              step={1}
              value={form.sortOrder}
              onChange={(event) =>
                setForm((current) => ({ ...current, sortOrder: event.target.value }))
              }
              dir="ltr"
              className={`input text-end ${fieldErrors.sortOrder ? 'border-rose-400' : ''}`}
            />
            <p className="mt-1 text-xs text-slate-400">{t('categories.sortOrderHint')}</p>
            {fieldErrors.sortOrder ? (
              <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.sortOrder}</p>
            ) : null}
          </div>

          <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div>
              <p className="text-sm font-bold text-slate-800">{t('categories.active')}</p>
              <p className="mt-0.5 text-xs text-slate-500">{t('categories.activeHint')}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.isActive}
              aria-label={t('categories.active')}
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
        title={t('categories.deleteTitle')}
        message={t('categories.deleteConfirm', { name: deleteTarget?.name ?? '' })}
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

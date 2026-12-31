import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Pencil, Plus, RefreshCw, Trash2, Upload, Utensils, X } from 'lucide-react';
import { api } from '../../lib/api';
import { firstFieldError, parseApiError } from '../../lib/apiError';
import { useApiError } from '../../hooks/useApiError';
import { useLanguage } from '../../i18n/LanguageContext';
import { useToast } from '../../components/Toast';
import { money } from '../../lib/format';
import type {
  Category,
  LaravelCollection,
  LaravelResource,
  MenuItem,
} from '../../types/api';
import { EmptyState, ErrorBanner, PageHeader, Spinner } from '../../components/ui';
import { ConfirmDialog, Modal } from '../../components/Modal';
import { MenuItemImage } from '../../components/MenuItemImage';

interface MenuItemFormState {
  name: string;
  categoryId: string;
  description: string;
  price: string;
  isAvailable: boolean;
  imageFile: File | null;
  removeImage: boolean;
}

const emptyForm: MenuItemFormState = {
  name: '',
  categoryId: '',
  description: '',
  price: '',
  isAvailable: true,
  imageFile: null,
  removeImage: false,
};

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;
const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/;

interface FormFieldErrors {
  name?: string;
  category_id?: string;
  price?: string;
  image?: string;
  description?: string;
}

export function MenuItemsPage() {
  const { t } = useLanguage();
  const apiError = useApiError();
  const { showToast } = useToast();

  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | number>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'available' | 'unavailable'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MenuItem | null>(null);
  const [form, setForm] = useState<MenuItemFormState>(emptyForm);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FormFieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [deleteTarget, setDeleteTarget] = useState<MenuItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const fetchData = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      try {
        const [categoriesRes, itemsRes] = await Promise.all([
          api.get<LaravelCollection<Category>>('/categories'),
          api.get<LaravelCollection<MenuItem>>('/menu-items'),
        ]);
        setCategories(categoriesRes.data.data);
        setItems(itemsRes.data.data);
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
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (!form.imageFile) {
      setImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(form.imageFile);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [form.imageFile]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category_id !== categoryFilter) return false;
      if (availabilityFilter === 'available' && !item.is_available) return false;
      if (availabilityFilter === 'unavailable' && item.is_available) return false;
      if (!query) return true;
      return (
        item.name.toLowerCase().includes(query) ||
        (item.description ?? '').toLowerCase().includes(query)
      );
    });
  }, [items, search, categoryFilter, availabilityFilter]);

  const availableCount = useMemo(
    () => items.filter((item) => item.is_available).length,
    [items],
  );

  const categoryNameById = useMemo(() => {
    const map = new Map<number, string>();
    for (const category of categories) map.set(category.id, category.name);
    return map;
  }, [categories]);

  const openCreateModal = () => {
    const defaultCategory =
      typeof categoryFilter === 'number'
        ? String(categoryFilter)
        : categories[0]
          ? String(categories[0].id)
          : '';
    setEditing(null);
    setForm({ ...emptyForm, categoryId: defaultCategory });
    setFieldErrors({});
    setFormError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setModalOpen(true);
  };

  const openEditModal = (item: MenuItem) => {
    setEditing(item);
    setForm({
      name: item.name,
      categoryId: String(item.category_id),
      description: item.description ?? '',
      price: String(item.price),
      isAvailable: item.is_available,
      imageFile: null,
      removeImage: false,
    });
    setFieldErrors({});
    setFormError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setModalOpen(true);
  };

  const closeModal = () => {
    if (submitting) return;
    setModalOpen(false);
    setEditing(null);
    setFieldErrors({});
    setFormError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileChange = (file: File | null) => {
    setFieldErrors((current) => ({ ...current, image: undefined }));
    if (!file) {
      setForm((current) => ({ ...current, imageFile: null }));
      return;
    }
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setFieldErrors((current) => ({ ...current, image: t('menu.imageTypeError') }));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      setFieldErrors((current) => ({ ...current, image: t('menu.imageSizeError') }));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setForm((current) => ({ ...current, imageFile: file, removeImage: false }));
  };

  const handleRemoveImage = () => {
    if (fileInputRef.current) fileInputRef.current.value = '';
    setFieldErrors((current) => ({ ...current, image: undefined }));
    if (form.imageFile) {
      // Drop the newly selected file and keep the existing image (if any).
      setForm((current) => ({ ...current, imageFile: null, removeImage: false }));
      return;
    }
    setForm((current) => ({
      ...current,
      removeImage: Boolean(editing?.image_url),
    }));
  };

  const validateForm = (): boolean => {
    const errors: FormFieldErrors = {};
    if (form.name.trim() === '') {
      errors.name = t('menu.nameRequired');
    }
    if (form.categoryId === '') {
      errors.category_id = t('menu.categoryRequired');
    }
    const priceText = form.price.trim();
    if (!PRICE_PATTERN.test(priceText)) {
      errors.price = t('menu.priceInvalid');
    } else {
      const priceValue = Number.parseFloat(priceText);
      if (!Number.isFinite(priceValue) || priceValue < 0 || priceValue > 99999999.99) {
        errors.price = t('menu.priceInvalid');
      }
    }
    if (form.imageFile) {
      if (!ALLOWED_IMAGE_TYPES.includes(form.imageFile.type)) {
        errors.image = t('menu.imageTypeError');
      } else if (form.imageFile.size > MAX_IMAGE_SIZE) {
        errors.image = t('menu.imageSizeError');
      }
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
      const formData = new FormData();
      formData.append('category_id', form.categoryId);
      formData.append('name', form.name.trim());
      formData.append('description', form.description.trim());
      formData.append('price', Number(form.price.trim()).toFixed(2));
      formData.append('is_available', form.isAvailable ? '1' : '0');

      if (form.imageFile) {
        formData.append('image', form.imageFile);
      }

      if (editing) {
        formData.append('_method', 'PUT');
        if (form.removeImage && !form.imageFile) {
          formData.append('image', '');
        }
        await api.post<LaravelResource<MenuItem>>(`/menu-items/${editing.id}`, formData);
        showToast(t('menu.updated'), 'success');
      } else {
        await api.post<LaravelResource<MenuItem>>('/menu-items', formData);
        showToast(t('menu.created'), 'success');
      }
      setModalOpen(false);
      setEditing(null);
      await fetchData(true);
    } catch (error) {
      const parsed = parseApiError(error);
      setFormError(apiError(error, 'menu.saveFailed'));
      setFieldErrors({
        name: firstFieldError(parsed, 'name') ?? undefined,
        category_id: firstFieldError(parsed, 'category_id') ?? undefined,
        price: firstFieldError(parsed, 'price') ?? undefined,
        image: firstFieldError(parsed, 'image') ?? undefined,
        description: firstFieldError(parsed, 'description') ?? undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleAvailability = async (item: MenuItem) => {
    if (togglingId !== null) return;
    setTogglingId(item.id);
    try {
      const response = await api.patch<LaravelResource<MenuItem>>(
        `/menu-items/${item.id}/availability`,
        { is_available: !item.is_available },
      );
      const updated = response.data.data;
      setItems((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
      showToast(t('menu.availabilityUpdated'), 'success');
    } catch (error) {
      showToast(apiError(error, 'menu.availabilityFailed'), 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.delete(`/menu-items/${deleteTarget.id}`);
      showToast(t('menu.deleted'), 'success');
      setDeleteTarget(null);
      await fetchData(true);
    } catch (error) {
      showToast(apiError(error, 'menu.deleteFailed'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const previewSrc =
    imagePreview ?? (editing && !form.removeImage ? editing.image_url : null);
  const hasExistingImage = Boolean(editing?.image_url && !form.removeImage);

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHeader
        title={t('menu.title')}
        subtitle={t('menu.subtitle')}
        actions={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void fetchData(true)}
              disabled={refreshing || loading}
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </button>
            <button type="button" className="btn-primary" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              {t('menu.add')}
            </button>
          </>
        }
      />

      {loadError ? (
        <>
          <ErrorBanner message={loadError} />
          <button type="button" className="btn-secondary" onClick={() => void fetchData()}>
            {t('common.retry')}
          </button>
        </>
      ) : (
        <>
          <div className="card mb-4 grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_180px_170px]">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('menu.searchPlaceholder')}
              className="input"
              aria-label={t('menu.searchPlaceholder')}
            />
            <select
              value={categoryFilter === 'all' ? 'all' : String(categoryFilter)}
              onChange={(event) =>
                setCategoryFilter(event.target.value === 'all' ? 'all' : Number(event.target.value))
              }
              className="input"
              aria-label={t('menu.filterCategory')}
            >
              <option value="all">{t('common.all')}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <select
              value={availabilityFilter}
              onChange={(event) =>
                setAvailabilityFilter(event.target.value as 'all' | 'available' | 'unavailable')
              }
              className="input"
              aria-label={t('menu.filterAvailability')}
            >
              <option value="all">{t('common.all')}</option>
              <option value="available">{t('menu.availableOnly')}</option>
              <option value="unavailable">{t('menu.unavailableOnly')}</option>
            </select>
          </div>

          {loading ? (
            <div className="card flex items-center justify-center gap-3 py-16 text-slate-500">
              <Spinner className="h-6 w-6 text-brand-600" />
              <span className="text-sm font-semibold">{t('common.loading')}</span>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<Utensils className="h-6 w-6" />}
                title={t('menu.empty')}
                hint={t('menu.emptyHint')}
                action={
                  <button type="button" className="btn-primary" onClick={openCreateModal}>
                    <Plus className="h-4 w-4" />
                    {t('menu.add')}
                  </button>
                }
              />
            </div>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">
                <span className="rounded-full bg-white px-3 py-1 ring-1 ring-slate-200">
                  {t('menu.itemsCount', { count: filteredItems.length })}
                </span>
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-700 ring-1 ring-emerald-200">
                  {t('menu.availableCount', { count: availableCount })}
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {filteredItems.map((item) => {
                  const isToggling = togglingId === item.id;
                  return (
                    <article
                      key={item.id}
                      className={`card flex flex-col overflow-hidden ${
                        item.is_available ? '' : 'opacity-80'
                      }`}
                    >
                      <div className="relative h-36 w-full overflow-hidden bg-slate-100">
                        <MenuItemImage
                          src={item.image_url}
                          alt={item.name}
                          className="h-full w-full"
                          iconClassName="h-8 w-8"
                        />
                        <span
                          className={`absolute top-2 start-2 badge shadow-sm ${
                            item.is_available
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {item.is_available ? t('pos.available') : t('pos.unavailable')}
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="truncate text-base font-extrabold text-slate-900">
                              {item.name}
                            </h3>
                            <p className="mt-0.5 text-[11px] font-bold text-brand-600">
                              {categoryNameById.get(item.category_id) ?? '\u2014'}
                            </p>
                          </div>
                          <span className="shrink-0 text-base font-extrabold text-slate-900">
                            {money(item.price)} {t('common.currency')}
                          </span>
                        </div>

                        <p className="mt-2 line-clamp-2 min-h-[2.5rem] text-xs leading-5 text-slate-500">
                          {item.description || '\u2014'}
                        </p>

                        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={item.is_available}
                            onClick={() => void handleToggleAvailability(item)}
                            disabled={isToggling}
                            className="flex items-center gap-2 rounded-lg px-1 py-0.5 text-xs font-bold text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
                          >
                            <span
                              className={`flex h-6 w-11 items-center rounded-full p-0.5 transition ${
                                item.is_available
                                  ? 'justify-end bg-emerald-500'
                                  : 'justify-start bg-slate-300'
                              }`}
                            >
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white shadow">
                                {isToggling ? <Spinner className="h-3 w-3 text-slate-500" /> : null}
                              </span>
                            </span>
                            <span
                              className={
                                item.is_available ? 'text-emerald-700' : 'text-slate-400'
                              }
                            >
                              {item.is_available ? t('pos.available') : t('pos.unavailable')}
                            </span>
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="rounded-lg p-2 text-slate-500 transition hover:bg-brand-50 hover:text-brand-700"
                              title={t('common.edit')}
                              aria-label={t('common.edit')}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              className="rounded-lg p-2 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                              title={t('common.delete')}
                              aria-label={t('common.delete')}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}

      <Modal
        open={modalOpen}
        title={editing ? t('menu.edit') : t('menu.add')}
        onClose={closeModal}
        size="lg"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={closeModal} disabled={submitting}>
              {t('common.cancel')}
            </button>
            <button type="submit" form="menu-item-form" className="btn-primary" disabled={submitting}>
              {submitting ? <Spinner className="h-4 w-4" /> : null}
              {submitting ? t('common.saving') : t('common.save')}
            </button>
          </>
        }
      >
        <form id="menu-item-form" onSubmit={(event) => void handleSubmit(event)} className="space-y-4" noValidate>
          {formError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {formError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="menu-item-name" className="label">
                {t('menu.name')}
              </label>
              <input
                id="menu-item-name"
                type="text"
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                placeholder={t('menu.namePlaceholder')}
                maxLength={255}
                className={`input ${fieldErrors.name ? 'border-rose-400' : ''}`}
                autoFocus
              />
              {fieldErrors.name ? (
                <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.name}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="menu-item-category" className="label">
                {t('menu.category')}
              </label>
              <select
                id="menu-item-category"
                value={form.categoryId}
                onChange={(event) =>
                  setForm((current) => ({ ...current, categoryId: event.target.value }))
                }
                className={`input ${fieldErrors.category_id ? 'border-rose-400' : ''}`}
              >
                <option value="">{t('menu.selectCategory')}</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
              {fieldErrors.category_id ? (
                <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.category_id}</p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]">
            <div>
              <label htmlFor="menu-item-price" className="label">
                {t('menu.price')} ({t('common.currency')})
              </label>
              <input
                id="menu-item-price"
                type="number"
                inputMode="decimal"
                min={0}
                step={0.01}
                value={form.price}
                onChange={(event) => setForm((current) => ({ ...current, price: event.target.value }))}
                placeholder={t('menu.pricePlaceholder')}
                dir="ltr"
                className={`input text-end ${fieldErrors.price ? 'border-rose-400' : ''}`}
              />
              {fieldErrors.price ? (
                <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.price}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="menu-item-description" className="label">
                {t('menu.description')} <span className="font-normal text-slate-400">({t('common.optional')})</span>
              </label>
              <textarea
                id="menu-item-description"
                value={form.description}
                onChange={(event) =>
                  setForm((current) => ({ ...current, description: event.target.value }))
                }
                rows={3}
                maxLength={5000}
                placeholder={t('menu.descriptionPlaceholder')}
                className={`input resize-none ${fieldErrors.description ? 'border-rose-400' : ''}`}
              />
              {fieldErrors.description ? (
                <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.description}</p>
              ) : null}
            </div>
          </div>

          <div>
            <p className="label">{t('menu.image')}</p>
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
              {previewSrc ? (
                <div className="relative overflow-hidden rounded-lg">
                  <MenuItemImage
                    src={previewSrc}
                    alt={t('menu.image')}
                    className="h-36 w-full"
                    iconClassName="h-8 w-8"
                  />
                  <button
                    type="button"
                    onClick={handleRemoveImage}
                    className="absolute top-2 end-2 inline-flex items-center gap-1 rounded-lg bg-white/95 px-2 py-1 text-[11px] font-bold text-rose-600 shadow transition hover:bg-rose-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    {t('menu.removeImage')}
                  </button>
                </div>
              ) : (
                <div className="flex h-28 flex-col items-center justify-center gap-1 rounded-lg bg-white text-slate-400">
                  <Utensils className="h-6 w-6" />
                  <span className="text-xs font-semibold">{t('menu.noImage')}</span>
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label
                  htmlFor="menu-item-image"
                  className="btn-secondary cursor-pointer btn-sm"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {previewSrc ? t('menu.changeImage') : t('menu.chooseImage')}
                </label>
                <input
                  ref={fileInputRef}
                  id="menu-item-image"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(event) => {
                    handleFileChange(event.target.files?.[0] ?? null);
                  }}
                  className="sr-only"
                />
                <span className="text-[11px] text-slate-400">{t('menu.imageHint')}</span>
              </div>
              {hasExistingImage && !imagePreview ? (
                <p className="mt-2 text-[11px] font-semibold text-slate-400">{t('menu.currentImage')}</p>
              ) : null}
              {fieldErrors.image ? (
                <p className="mt-2 text-xs font-semibold text-rose-600">{fieldErrors.image}</p>
              ) : null}
            </div>
          </div>

          <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div>
              <p className="text-sm font-bold text-slate-800">{t('menu.available')}</p>
              <p className="mt-0.5 text-xs text-slate-500">{t('menu.availableHint')}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.isAvailable}
              aria-label={t('menu.available')}
              onClick={() => setForm((current) => ({ ...current, isAvailable: !current.isAvailable }))}
              className={`mt-0.5 flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${
                form.isAvailable ? 'justify-end bg-emerald-500' : 'justify-start bg-slate-300'
              }`}
            >
              <span className="h-5 w-5 rounded-full bg-white shadow" />
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('menu.deleteTitle')}
        message={t('menu.deleteConfirm', { name: deleteTarget?.name ?? '' })}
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

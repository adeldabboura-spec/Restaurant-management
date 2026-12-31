import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bike,
  Check,
  ChevronLeft,
  ClipboardList,
  Eye,
  EyeOff,
  Info,
  Minus,
  Plus,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  Users,
  Utensils,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useApiError } from '../hooks/useApiError';
import { useLanguage } from '../i18n/LanguageContext';
import { useToast } from '../components/Toast';
import {
  TABLE_STATUSES,
  isActiveOrderStatus,
  money,
  round2,
  tableStatusKey,
  toNumber,
} from '../lib/format';
import type {
  Category,
  LaravelCollection,
  LaravelResource,
  MenuItem,
  Order,
  OrderType,
  RestaurantTable,
  TableStatus,
} from '../types/api';
import { PageHeader, EmptyState, ErrorBanner, Spinner } from '../components/ui';
import { TableBillModal } from '../components/TableBillModal';
import { ReceiptModal } from '../components/Receipt';
import { ConfirmDialog } from '../components/Modal';
import { MenuItemImage } from '../components/MenuItemImage';

interface CartLine {
  menuItemId: number;
  name: string;
  price: number;
  quantity: number;
  notes: string;
}

const TAX_RATE = 0.15;

const tableCardStyles: Record<TableStatus, string> = {
  available: 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:border-emerald-400',
  occupied: 'border-rose-200 bg-rose-50 text-rose-900 hover:border-rose-400',
  reserved: 'border-amber-200 bg-amber-50 text-amber-900 hover:border-amber-400',
};

const tableDotStyles: Record<TableStatus, string> = {
  available: 'bg-emerald-500',
  occupied: 'bg-rose-500',
  reserved: 'bg-amber-500',
};

const orderTypeOptions: { value: OrderType; labelKey: 'pos.dineIn' | 'pos.takeaway' | 'pos.delivery'; icon: typeof Utensils }[] = [
  { value: 'dine_in', labelKey: 'pos.dineIn', icon: Utensils },
  { value: 'takeaway', labelKey: 'pos.takeaway', icon: ShoppingBag },
  { value: 'delivery', labelKey: 'pos.delivery', icon: Bike },
];

export function PosPage() {
  const { t } = useLanguage();
  const apiError = useApiError();
  const { showToast } = useToast();

  const [categories, setCategories] = useState<Category[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [tableFilter, setTableFilter] = useState<'all' | TableStatus>('all');
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [togglingItemId, setTogglingItemId] = useState<number | null>(null);

  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [orderNotes, setOrderNotes] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  const [tableBillTableId, setTableBillTableId] = useState<number | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [receiptNotice, setReceiptNotice] = useState<string | null>(null);

  const fetchAll = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLoadError(null);
      try {
        const [categoriesRes, itemsRes, tablesRes, ordersRes] = await Promise.all([
          api.get<LaravelCollection<Category>>('/categories', { params: { active_only: 1 } }),
          api.get<LaravelCollection<MenuItem>>('/menu-items'),
          api.get<LaravelCollection<RestaurantTable>>('/tables'),
          api.get<LaravelCollection<Order>>('/orders'),
        ]);
        setCategories(categoriesRes.data.data);
        setMenuItems(itemsRes.data.data);
        setTables(tablesRes.data.data);
        setOrders(ordersRes.data.data);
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
    void fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (selectedTableId === null) return;
    const table = tables.find((item) => item.id === selectedTableId);
    if (!table || (table.status !== 'available' && table.status !== 'occupied')) {
      setSelectedTableId(null);
    }
  }, [tables, selectedTableId]);

  const activeCategoryIds = useMemo(() => new Set(categories.map((category) => category.id)), [categories]);

  const posMenuItems = useMemo(
    () => menuItems.filter((item) => activeCategoryIds.has(item.category_id)),
    [menuItems, activeCategoryIds],
  );

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return posMenuItems.filter((item) => {
      const matchesCategory = selectedCategoryId === null || item.category_id === selectedCategoryId;
      if (!matchesCategory) return false;
      if (!query) return true;
      return (
        item.name.toLowerCase().includes(query) ||
        (item.description ?? '').toLowerCase().includes(query)
      );
    });
  }, [posMenuItems, selectedCategoryId, search]);

  const activeOrders = useMemo(
    () => orders.filter((order) => isActiveOrderStatus(order.status)),
    [orders],
  );

  const activeDineInOrderByTable = useMemo(() => {
    const map = new Map<number, Order>();
    for (const order of activeOrders) {
      if (order.order_type === 'dine_in' && order.table_id !== null && !map.has(order.table_id)) {
        map.set(order.table_id, order);
      }
    }
    return map;
  }, [activeOrders]);

  const filteredTables = useMemo(
    () => (tableFilter === 'all' ? tables : tables.filter((table) => table.status === tableFilter)),
    [tables, tableFilter],
  );

  const selectedTable = useMemo(
    () => tables.find((table) => table.id === selectedTableId) ?? null,
    [tables, selectedTableId],
  );

  const tableStatusCounts = useMemo(() => {
    const counts: Record<'all' | TableStatus, number> = {
      all: tables.length,
      available: 0,
      occupied: 0,
      reserved: 0,
    };
    for (const table of tables) {
      counts[table.status] += 1;
    }
    return counts;
  }, [tables]);

  const subtotal = useMemo(
    () => round2(cart.reduce((sum, line) => sum + line.price * line.quantity, 0)),
    [cart],
  );

  const discountValue = discountInput.trim() === '' ? 0 : Number.parseFloat(discountInput);
  const discountIsValid =
    discountInput.trim() === '' ||
    (Number.isFinite(discountValue) && discountValue >= 0 && discountValue <= subtotal);
  const safeDiscount = discountIsValid ? Math.min(Math.max(discountValue, 0), subtotal) : 0;
  const estimatedTax = round2((subtotal - safeDiscount) * TAX_RATE);
  const estimatedTotal = round2(subtotal - safeDiscount + estimatedTax);
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);

  const handleTableClick = (table: RestaurantTable) => {
    const tableOrder = activeDineInOrderByTable.get(table.id);
    if (table.status === 'occupied' || tableOrder) {
      setTableBillTableId(table.id);
      return;
    }
    if (table.status === 'available') {
      setSelectedTableId((current) => (current === table.id ? null : table.id));
      setOrderType('dine_in');
      setSubmitError(null);
      return;
    }
    showToast(t('pos.tableNotAvailable'), 'warning');
  };

  const handleAddOrderToTable = (tableId: number) => {
    setTableBillTableId(null);
    setSelectedTableId(tableId);
    setOrderType('dine_in');
    setSubmitError(null);
  };

  const handleTableSettled = (tableId: number) => {
    setTableBillTableId(null);
    setSelectedTableId((current) => (current === tableId ? null : current));
    void fetchAll(true);
  };

  const handleOrderTypeChange = (nextType: OrderType) => {
    setOrderType(nextType);
    setSubmitError(null);
    if (nextType !== 'dine_in') {
      setSelectedTableId(null);
    }
  };

  const addToCart = (item: MenuItem) => {
    if (!item.is_available) {
      showToast(t('pos.itemUnavailableToast', { name: item.name }), 'warning');
      return;
    }
    setCart((current) => {
      const existing = current.find((line) => line.menuItemId === item.id);
      if (existing) {
        if (existing.quantity >= 1000) {
          showToast(t('pos.quantityLimit'), 'warning');
          return current;
        }
        return current.map((line) =>
          line.menuItemId === item.id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [
        ...current,
        {
          menuItemId: item.id,
          name: item.name,
          price: toNumber(item.price),
          quantity: 1,
          notes: '',
        },
      ];
    });
  };

  const changeQuantity = (menuItemId: number, delta: number) => {
    setCart((current) =>
      current
        .map((line) => {
          if (line.menuItemId !== menuItemId) return line;
          const nextQuantity = line.quantity + delta;
          if (nextQuantity > 1000) {
            showToast(t('pos.quantityLimit'), 'warning');
            return line;
          }
          return { ...line, quantity: nextQuantity };
        })
        .filter((line) => line.quantity > 0),
    );
  };

  const updateLineNotes = (menuItemId: number, notes: string) => {
    setCart((current) =>
      current.map((line) => (line.menuItemId === menuItemId ? { ...line, notes } : line)),
    );
  };

  const removeLine = (menuItemId: number) => {
    setCart((current) => current.filter((line) => line.menuItemId !== menuItemId));
  };

  const clearCart = () => {
    setCart([]);
    setOrderNotes('');
    setDiscountInput('');
    setSubmitError(null);
    setClearConfirmOpen(false);
  };

  const handleToggleAvailability = async (item: MenuItem) => {
    if (togglingItemId !== null) return;
    setTogglingItemId(item.id);
    try {
      const response = await api.patch<LaravelResource<MenuItem>>(
        `/menu-items/${item.id}/availability`,
        { is_available: !item.is_available },
      );
      const updated = response.data.data;
      setMenuItems((current) =>
        current.map((menuItem) => (menuItem.id === updated.id ? updated : menuItem)),
      );
      showToast(t('pos.availabilityUpdated'), 'success');
    } catch (error) {
      showToast(apiError(error, 'pos.toggleAvailabilityFailed'), 'error');
    } finally {
      setTogglingItemId(null);
    }
  };

  const handleCreateOrder = async () => {
    setSubmitError(null);

    if (orderType === 'dine_in' && selectedTableId === null) {
      setSubmitError(t('errors.tableRequired'));
      return;
    }
    if (cart.length === 0) {
      setSubmitError(t('pos.cartRequired'));
      return;
    }
    if (!discountIsValid) {
      setSubmitError(t('pos.discountInvalid'));
      return;
    }
    if (
      orderType === 'dine_in' &&
      selectedTable &&
      selectedTable.status !== 'available' &&
      selectedTable.status !== 'occupied'
    ) {
      setSubmitError(t('pos.tableNotAvailable'));
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.post<LaravelResource<Order>>('/orders', {
        order_type: orderType,
        table_id: orderType === 'dine_in' ? selectedTableId : null,
        discount: round2(safeDiscount),
        notes: orderNotes.trim() === '' ? null : orderNotes.trim(),
        items: cart.map((line) => ({
          menu_item_id: line.menuItemId,
          quantity: line.quantity,
          notes: line.notes.trim() === '' ? null : line.notes.trim(),
        })),
      });
      const createdOrder = response.data.data;
      showToast(t('pos.orderCreated', { id: createdOrder.id }), 'success');
      setCart([]);
      setOrderNotes('');
      setDiscountInput('');
      setSelectedTableId(null);
      setOrderType('dine_in');
      setReceiptNotice(`${t('pos.orderCreated', { id: createdOrder.id })} ${t('pos.orderCreatedHint')}`);
      setReceiptOrder(createdOrder);
      void fetchAll(true);
    } catch (error) {
      setSubmitError(apiError(error, 'errors.unexpected'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1700px]">
      <PageHeader
        title={t('pos.title')}
        subtitle={t('pos.subtitle')}
        actions={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void fetchAll(true)}
              disabled={refreshing || loading}
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </button>
            <Link to="/orders" className="btn-primary">
              <ClipboardList className="h-4 w-4" />
              {t('pos.goToOrders')}
              {activeOrders.length > 0 ? (
                <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs font-extrabold">
                  {activeOrders.length}
                </span>
              ) : null}
            </Link>
          </>
        }
      />

      {loadError ? (
        <ErrorBanner message={loadError} />
      ) : loading ? (
        <div className="card flex items-center justify-center gap-3 py-16 text-slate-500">
          <Spinner className="h-6 w-6 text-brand-600" />
          <span className="text-sm font-semibold">{t('common.loading')}</span>
        </div>
      ) : (
        <>
          <section className="card mb-5 p-4">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                  <UtensilsCrossed className="h-4 w-4 text-brand-600" />
                  {t('pos.tablesTitle')}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">{t('pos.tablesHint')}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', ...TABLE_STATUSES] as const).map((status) => {
                  const label =
                    status === 'all' ? t('common.all') : t(tableStatusKey(status));
                  const active = tableFilter === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setTableFilter(status)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {status !== 'all' ? (
                        <span className={`h-2 w-2 rounded-full ${tableDotStyles[status]}`} />
                      ) : null}
                      {label}
                      <span
                        className={`rounded-full px-1.5 text-[10px] ${
                          active ? 'bg-white/20' : 'bg-white text-slate-500'
                        }`}
                      >
                        {tableStatusCounts[status]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {filteredTables.length === 0 ? (
              <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
                {t('pos.tableMapEmpty')}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8">
                {filteredTables.map((table) => {
                  const tableOrder = activeDineInOrderByTable.get(table.id);
                  const isSelected = orderType === 'dine_in' && selectedTableId === table.id;
                  return (
                    <button
                      key={table.id}
                      type="button"
                      onClick={() => handleTableClick(table)}
                      className={`relative flex flex-col gap-1 rounded-xl border-2 p-2.5 text-start transition ${
                        isSelected
                          ? 'border-brand-500 bg-brand-50 text-brand-900 ring-2 ring-brand-500/30'
                          : tableCardStyles[table.status]
                      }`}
                    >
                      {isSelected ? (
                        <span className="absolute -top-2 -end-2 flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-white shadow">
                          <Check className="h-3 w-3" />
                        </span>
                      ) : null}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-base font-extrabold leading-none">{table.table_number}</span>
                        <span className={`h-2.5 w-2.5 rounded-full ${tableDotStyles[table.status]}`} />
                      </div>
                      <span className="flex items-center gap-1 text-[11px] font-semibold opacity-75">
                        <Users className="h-3.5 w-3.5" />
                        {table.capacity} {t('pos.seats')}
                      </span>
                      <span className="text-[11px] font-bold">{t(tableStatusKey(table.status))}</span>
                      {tableOrder ? (
                        <span className="mt-0.5 flex items-center justify-between gap-1 rounded-lg bg-white/80 px-1.5 py-1 text-[10px] font-extrabold text-slate-800">
                          <span className="inline-flex min-w-0 items-center gap-1">
                            <ReceiptText className="h-3 w-3 shrink-0" />
                            <span className="truncate">
                              #{tableOrder.id} · {t('tableBill.button')}
                            </span>
                          </span>
                          <ChevronLeft className="h-3 w-3 shrink-0 rtl:rotate-180" />
                        </span>
                      ) : table.status === 'occupied' ? (
                        <span className="mt-0.5 inline-flex items-center gap-1 rounded-lg bg-white/80 px-1.5 py-1 text-[10px] font-extrabold text-slate-800">
                          <ReceiptText className="h-3 w-3 shrink-0" />
                          <span className="truncate">{t('tableBill.button')}</span>
                          <ChevronLeft className="h-3 w-3 shrink-0 rtl:rotate-180" />
                        </span>
                      ) : isSelected ? (
                        <span className="mt-0.5 text-[10px] font-extrabold text-brand-700">
                          {t('pos.selected')}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
            <section className="min-w-0">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-extrabold text-slate-900">{t('pos.menuTitle')}</h2>
                <div className="relative w-full sm:w-72">
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t('pos.searchPlaceholder')}
                    className="input ps-3"
                    aria-label={t('pos.searchPlaceholder')}
                  />
                </div>
              </div>

              <div className="mb-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId(null)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    selectedCategoryId === null
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {t('pos.allCategories')}
                </button>
                {categories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => setSelectedCategoryId(category.id)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                      selectedCategoryId === category.id
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {category.name}
                  </button>
                ))}
              </div>

              {filteredItems.length === 0 ? (
                <div className="card">
                  <EmptyState
                    icon={<UtensilsCrossed className="h-6 w-6" />}
                    title={t('pos.noMenuItems')}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 md:grid-cols-3 2xl:grid-cols-4">
                  {filteredItems.map((item) => {
                    const unavailable = !item.is_available;
                    const isToggling = togglingItemId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`group relative overflow-hidden rounded-2xl border bg-white shadow-sm transition ${
                          unavailable
                            ? 'border-slate-200 opacity-75'
                            : 'border-slate-200 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => addToCart(item)}
                          className="flex w-full flex-col text-start"
                          aria-label={`${item.name} - ${money(item.price)}`}
                        >
                          <div className="relative h-24 w-full overflow-hidden bg-slate-100 sm:h-28">
                            <MenuItemImage
                              src={item.image_url}
                              alt={item.name}
                              className="h-full w-full"
                            />
                            {unavailable ? (
                              <span className="absolute inset-x-0 bottom-0 bg-slate-900/75 px-2 py-1 text-center text-[11px] font-bold text-white">
                                {t('pos.unavailable')}
                              </span>
                            ) : null}
                          </div>
                          <div className="flex w-full flex-1 flex-col gap-1 p-3">
                            <p className="line-clamp-1 text-sm font-extrabold text-slate-900">{item.name}</p>
                            {item.description ? (
                              <p className="line-clamp-2 min-h-[2rem] text-xs leading-4 text-slate-500">
                                {item.description}
                              </p>
                            ) : (
                              <span className="min-h-[2rem]" />
                            )}
                            <div className="mt-1 flex items-center justify-between gap-2">
                              <span
                                className={`text-sm font-extrabold ${
                                  unavailable ? 'text-slate-400' : 'text-brand-700'
                                }`}
                              >
                                {money(item.price)} {t('common.currency')}
                              </span>
                              <span
                                className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                                  unavailable
                                    ? 'bg-slate-100 text-slate-400'
                                    : 'bg-brand-600 text-white group-hover:bg-brand-700'
                                }`}
                              >
                                <Plus className="h-4 w-4" />
                              </span>
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleToggleAvailability(item)}
                          disabled={isToggling}
                          title={item.is_available ? t('pos.markUnavailable') : t('pos.markAvailable')}
                          aria-label={item.is_available ? t('pos.markUnavailable') : t('pos.markAvailable')}
                          className={`absolute top-2 end-2 z-10 flex h-8 w-8 items-center justify-center rounded-lg border shadow-sm backdrop-blur transition disabled:opacity-50 ${
                            item.is_available
                              ? 'border-emerald-200 bg-white/90 text-emerald-600 hover:bg-emerald-50'
                              : 'border-slate-300 bg-white/90 text-slate-500 hover:bg-slate-100'
                          }`}
                        >
                          {isToggling ? (
                            <Spinner className="h-4 w-4" />
                          ) : item.is_available ? (
                            <Eye className="h-4 w-4" />
                          ) : (
                            <EyeOff className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <aside className="card p-4 lg:sticky lg:top-20">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100 text-brand-700">
                    <ShoppingCart className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">{t('pos.cartTitle')}</h2>
                    <p className="text-xs text-slate-500">
                      {t('pos.cartCount', { count: cartCount })}
                    </p>
                  </div>
                </div>
                {cart.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setClearConfirmOpen(true)}
                    className="btn-ghost btn-sm text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('pos.clearCart')}
                  </button>
                ) : null}
              </div>

              <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                {orderTypeOptions.map((option) => {
                  const Icon = option.icon;
                  const active = orderType === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => handleOrderTypeChange(option.value)}
                      className={`flex items-center justify-center gap-1.5 rounded-lg px-1.5 py-2 text-xs font-bold transition ${
                        active
                          ? 'bg-white text-brand-700 shadow-sm'
                          : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {t(option.labelKey)}
                    </button>
                  );
                })}
              </div>

              {orderType === 'dine_in' ? (
                <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                      {t('pos.table')}
                    </p>
                    {selectedTable ? (
                      <p className="truncate text-sm font-extrabold text-brand-700">
                        {selectedTable.table_number} · {selectedTable.capacity} {t('pos.seats')}
                      </p>
                    ) : (
                      <p className="truncate text-xs font-semibold text-amber-700">
                        {t('pos.selectAvailableTableFirst')}
                      </p>
                    )}
                  </div>
                  {selectedTable ? (
                    <button
                      type="button"
                      onClick={() => setSelectedTableId(null)}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-rose-600"
                      aria-label={t('common.close')}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              ) : null}

              {orderType === 'dine_in' &&
              selectedTable &&
              (selectedTable.status === 'occupied' || activeDineInOrderByTable.has(selectedTable.id)) ? (
                <button
                  type="button"
                  onClick={() => setTableBillTableId(selectedTable.id)}
                  className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2 text-xs font-extrabold text-brand-800 transition hover:bg-brand-100"
                >
                  <ReceiptText className="h-4 w-4" />
                  {t('tableBill.button')}
                </button>
              ) : null}

              {cart.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
                  <ShoppingCart className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-bold text-slate-600">{t('pos.cartEmpty')}</p>
                  <p className="mt-0.5 text-xs text-slate-400">{t('pos.cartEmptyHint')}</p>
                </div>
              ) : (
                <div className="max-h-72 space-y-2.5 overflow-y-auto pe-1">
                  {cart.map((line) => (
                    <div key={line.menuItemId} className="rounded-xl border border-slate-200 p-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">{line.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {money(line.price)} × {line.quantity}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeLine(line.menuItemId)}
                          className="rounded-lg p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                          aria-label={t('pos.removeItem')}
                          title={t('pos.removeItem')}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                          <button
                            type="button"
                            onClick={() => changeQuantity(line.menuItemId, -1)}
                            className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-slate-700 shadow-sm transition hover:text-brand-700 disabled:opacity-40"
                            aria-label="-"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-8 text-center text-sm font-extrabold text-slate-900">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => changeQuantity(line.menuItemId, 1)}
                            disabled={line.quantity >= 1000}
                            className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-slate-700 shadow-sm transition hover:text-brand-700 disabled:opacity-40"
                            aria-label="+"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <span className="text-sm font-extrabold text-slate-900">
                          {money(line.price * line.quantity)} {t('common.currency')}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={line.notes}
                        onChange={(event) => updateLineNotes(line.menuItemId, event.target.value)}
                        placeholder={t('pos.itemNotesPlaceholder')}
                        aria-label={t('pos.itemNotes')}
                        maxLength={500}
                        className="input mt-2 py-1.5 text-xs"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-3 space-y-3">
                <div>
                  <label htmlFor="pos-order-notes" className="label text-xs">
                    {t('pos.orderNotes')} <span className="font-normal text-slate-400">({t('common.optional')})</span>
                  </label>
                  <textarea
                    id="pos-order-notes"
                    value={orderNotes}
                    onChange={(event) => setOrderNotes(event.target.value)}
                    rows={2}
                    maxLength={2000}
                    placeholder={t('pos.orderNotesPlaceholder')}
                    className="input resize-none text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="pos-discount" className="label text-xs">
                    {t('pos.discount')} ({t('common.currency')})
                  </label>
                  <input
                    id="pos-discount"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step={0.01}
                    value={discountInput}
                    onChange={(event) => setDiscountInput(event.target.value)}
                    placeholder="0.00"
                    dir="ltr"
                    className={`input text-end text-xs ${
                      discountIsValid ? '' : 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                    }`}
                  />
                  {!discountIsValid ? (
                    <p className="mt-1 text-[11px] font-semibold text-rose-600">
                      {t('pos.discountInvalid')}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-sm">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">{t('pos.subtotal')}</span>
                    <span className="font-bold text-slate-700">
                      {money(subtotal)} {t('common.currency')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">{t('pos.discount')}</span>
                    <span className="font-bold text-slate-700">
                      - {money(safeDiscount)} {t('common.currency')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">{t('pos.tax')}</span>
                    <span className="font-bold text-slate-700">
                      {money(estimatedTax)} {t('common.currency')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                    <span className="text-sm font-extrabold text-slate-900">
                      {t('pos.estimatedTotal')}
                    </span>
                    <span className="text-base font-extrabold text-brand-700">
                      {money(estimatedTotal)} {t('common.currency')}
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-[11px] leading-5 text-sky-800">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{t('pos.serverTotalsNotice')}</span>
                </div>

                {submitError ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                    {submitError}
                  </div>
                ) : null}

                <button
                  type="button"
                  className="btn-primary w-full py-2.5"
                  onClick={() => void handleCreateOrder()}
                  disabled={submitting || cart.length === 0}
                >
                  {submitting ? (
                    <Spinner className="h-4 w-4" />
                  ) : (
                    <ShoppingCart className="h-4 w-4" />
                  )}
                  {submitting ? t('pos.creatingOrder') : t('pos.createOrder')}
                </button>
              </div>
            </aside>
          </div>
        </>
      )}

      <TableBillModal
        tableId={tableBillTableId}
        open={tableBillTableId !== null}
        onClose={() => setTableBillTableId(null)}
        onAddOrder={handleAddOrderToTable}
        onSettled={handleTableSettled}
      />

      <ReceiptModal
        order={receiptOrder}
        open={receiptOrder !== null}
        onClose={() => {
          setReceiptOrder(null);
          setReceiptNotice(null);
        }}
        notice={receiptNotice ?? undefined}
      />

      <ConfirmDialog
        open={clearConfirmOpen}
        title={t('pos.clearCart')}
        message={t('pos.clearCartConfirm')}
        confirmLabel={t('pos.clearCart')}
        cancelLabel={t('common.cancel')}
        tone="danger"
        onCancel={() => setClearConfirmOpen(false)}
        onConfirm={clearCart}
      />
    </div>
  );
}

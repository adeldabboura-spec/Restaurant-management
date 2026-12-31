export type UserRole = 'admin' | 'cashier' | 'kitchen';

export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'completed' | 'cancelled';

export type OrderType = 'dine_in' | 'takeaway' | 'delivery';

export type TableStatus = 'available' | 'occupied' | 'reserved';

export type ReservationStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: string | null;
  updated_at: string | null;
}

export interface Category {
  id: number;
  name: string;
  image: string | null;
  is_active: boolean;
  sort_order: number;
  menu_items_count?: number;
  created_at: string | null;
  updated_at: string | null;
}

export interface MenuItem {
  id: number;
  category_id: number;
  name: string;
  description: string | null;
  price: string;
  image: string | null;
  image_url: string | null;
  is_available: boolean;
  category?: Category;
  created_at: string | null;
  updated_at: string | null;
}

export interface RestaurantTable {
  id: number;
  table_number: string;
  capacity: number;
  status: TableStatus;
  created_at: string | null;
  updated_at: string | null;
}

export interface OrderItem {
  id: number;
  order_id: number;
  menu_item_id: number;
  quantity: number;
  unit_price: string;
  line_total: string;
  notes: string | null;
  menu_item?: MenuItem;
  created_at: string | null;
  updated_at: string | null;
}

export interface Order {
  id: number;
  table_id: number | null;
  user_id: number;
  order_type: OrderType;
  status: OrderStatus;
  subtotal: string;
  tax: string;
  discount: string;
  total_amount: string;
  notes: string | null;
  table?: RestaurantTable | null;
  user?: User;
  order_items?: OrderItem[];
  created_at: string | null;
  updated_at: string | null;
}

export interface TableBillItem {
  menu_item_id: number;
  item_name: string;
  total_quantity: number;
  unit_price: string;
  line_total: string;
}

export interface TableBill {
  table: RestaurantTable;
  orders: Order[];
  items: TableBillItem[];
  orders_count: number;
  subtotal: string;
  discount: string;
  tax: string;
  total: string;
}

export interface TableBillSettlement {
  table: RestaurantTable;
  settled_orders_count: number;
  settled_total: string;
}

export interface TopSellingItem {
  menu_item_id: number;
  name: string;
  quantity_sold: number;
  revenue: string;
}

export interface ReportSummary {
  total_sales: string;
  orders_count_by_status: Record<OrderStatus, number>;
  orders_by_type: Record<OrderType, number>;
  top_selling_items: TopSellingItem[];
}

export interface PublicTable {
  id: number;
  table_number: string;
  capacity: number;
  is_available: boolean;
}

export interface PublicTablesResponse {
  data: PublicTable[];
  meta?: {
    reserved_for: string | null;
    duration_minutes: number;
  };
}

export interface Reservation {
  id: number;
  table_id: number | null;
  customer_name: string;
  customer_phone: string;
  party_size: number;
  reserved_for: string;
  status: ReservationStatus;
  notes: string | null;
  table?: RestaurantTable | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface AuthResponse {
  message: string;
  user: User;
  token: string;
  token_type: string;
}

export interface LaravelCollection<T> {
  data: T[];
}

export interface LaravelResource<T> {
  data: T;
}

export interface ValidationErrorResponse {
  message: string;
  errors: Record<string, string[]>;
}

export type MenuCategory =
  | "Semua"
  | "Best Seller"
  | "Makanan"
  | "Lauk"
  | "Soto"
  | "Sayuran"
  | "Minuman"
  | "Paket";

export const CATEGORIES: MenuCategory[] = [
  "Semua",
  "Best Seller",
  "Makanan",
  "Lauk",
  "Soto",
  "Sayuran",
  "Minuman",
  "Paket",
];

export type OrderStatus = "new" | "processing" | "preparing" | "ready" | "done";
export type PaymentMethod = "Cash" | "Debit" | "QRIS";
export type StaffRole = "admin" | "cashier" | "kitchen";

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  created_at?: string;
}

export interface ManagedUser extends StaffUser {
  created_at: string;
  handled_transactions: number;
}

export interface ExpenseItem {
  id: string;
  description: string;
  amount: number;
  category: string;
  expense_date: string;
  created_at?: string;
}

export interface ReportTransaction {
  id?: string;
  order_number: string;
  created_at: string;
  customer_name?: string;
  order_type?: "dine-in" | "takeaway";
  status?: string;
  total_amount?: number;
  table_number?: number | null;
  payment_method: string;
  payment_status?: string;
  amount_paid: number;
  change_amount?: number;
  paid_at?: string | null;
  cashier_name?: string | null;
}

export function getDefaultRouteForRole(role?: string | null): string {
  if (role === "admin") return "/admin";
  if (role === "cashier") return "/kasir";
  if (role === "kitchen") return "/kitchen";
  return "/login";
}

export interface MenuItem {
  id: string | number;
  name: string;
  category: Exclude<MenuCategory, "Semua">;
  price: number;
  description: string;
  image: string | null;
  available: boolean;
}

export interface OrderItem {
  menu_id?: string | number;
  name: string;
  qty: number;
  price: number;
  notes?: string;
}

export interface Order {
  id: string;
  dbId?: string;
  table: number;
  customerName?: string;
  orderType?: "dine-in" | "takeaway";
  notes?: string;
  time: string;
  items: OrderItem[];
  status: OrderStatus;
  subtotal?: number;
  taxAmount?: number;
  serviceAmount?: number;
  total: number;
  paymentCode?: string;
  paymentMethod: PaymentMethod;
  paymentStatus?: "paid" | "pending";
  amountPaid?: number;
  changeAmount?: number;
  paidAt?: string | null;
  qrisUrl?: string | null;
  qrisString?: string | null;
  qrisExpiresAt?: string | null;
  gatewayMode?: string;
  midtransOrderId?: string | null;
  midtransTransactionStatus?: string | null;
  referenceNumber?: string | null;
  createdAt: string;
}

export interface CashierSummary {
  paid_count: number;
  total_paid_revenue: number;
  cash_total: number;
  cash_count: number;
  qris_total: number;
  qris_count: number;
  debit_total: number;
  debit_count: number;
  pending_count: number;
  pending_total: number;
}

export interface ReceiptData {
  id: string;
  order_number: string;
  payment_code?: string;
  customer_name?: string;
  order_type?: string;
  table_number?: number | null;
  created_at: string;
  subtotal_amount: number;
  tax_amount: number;
  service_amount: number;
  total_amount: number;
  payment_method: string;
  payment_status: string;
  amount_paid: number;
  change_amount: number;
  paid_at?: string | null;
  reference_number?: string | null;
  midtrans_order_id?: string | null;
  midtrans_transaction_id?: string | null;
  gateway_mode?: string;
  cashier_name?: string;
  items: Array<{
    name: string;
    quantity: number;
    unit_price: number;
    subtotal: number;
    item_notes?: string | null;
  }>;
  restaurant?: {
    name?: string;
    tagline?: string;
    address?: string;
    phone?: string;
    receipt_footer?: string;
  };
}

export interface RestaurantSettings {
  restaurant_name: string;
  tagline: string;
  welcome_message: string;
  address: string;
  phone: string;
  opening_hours: string;
  receipt_footer: string;
  is_ordering_open: boolean;
  session_duration_minutes: number;
  total_tables: number;
  allow_takeaway_qr: boolean;
  strict_session_lock: boolean;
  auto_release_table: boolean;
  enable_cash: boolean;
  enable_debit: boolean;
  enable_qris: boolean;
  qris_merchant_name: string;
  qris_nmid: string;
  tax_enabled: boolean;
  tax_percent: number;
  service_charge_enabled: boolean;
  service_charge_percent: number;
  sound_notification: boolean;
  auto_refresh_seconds: number;
  admin_display_name: string;
  admin_email: string;
  admin_role_label: string;
  updated_at?: string;
}

export const DEFAULT_RESTAURANT_SETTINGS: RestaurantSettings = {
  restaurant_name: "Saung Pete Cina",
  tagline: "Masakan Nusantara & Sunda Autentik",
  welcome_message: "Silakan pilih menu dan pesan langsung dari meja Anda",
  address: "RT.001/RW.001, Central Karang, Karang Tengah, Tangerang City, Banten 15157 (behind/near CBD Ciledug)",
  phone: "0812-8899-7766",
  opening_hours: "Setiap Hari, 10:00 - 22:00 WIB",
  receipt_footer: "Terima kasih telah berkunjung ke Saung Pete Cina!",
  is_ordering_open: true,
  session_duration_minutes: 15,
  total_tables: 12,
  allow_takeaway_qr: true,
  strict_session_lock: true,
  auto_release_table: true,
  enable_cash: true,
  enable_debit: true,
  enable_qris: true,
  qris_merchant_name: "SAUNG PETE CINA - QRIS",
  qris_nmid: "ID102003004005",
  tax_enabled: false,
  tax_percent: 10,
  service_charge_enabled: false,
  service_charge_percent: 5,
  sound_notification: true,
  auto_refresh_seconds: 5,
  admin_display_name: "Pemilik Saung",
  admin_email: "admin@saungpetecina.com",
  admin_role_label: "Admin Restoran",
};

const LOCAL_SETTINGS_KEY = "spc_restaurant_settings";

export function getCachedSettings(): RestaurantSettings {
  try {
    const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
    if (raw) {
      return { ...DEFAULT_RESTAURANT_SETTINGS, ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_RESTAURANT_SETTINGS };
}

export function setCachedSettings(settings: RestaurantSettings) {
  try {
    localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(settings));
    window.dispatchEvent(new CustomEvent("spc-settings-updated", { detail: settings }));
  } catch {
    // ignore
  }
}

export interface TableInfo {
  id: string;
  table_number: number;
  qr_token: string;
  qr_code_url: string;
  status: "available" | "occupied";
  session_expires_at: string | null;
  has_active_session: boolean;
  active_orders_count: number;
}

export const formatRp = (amount: number): string => {
  return "Rp " + Number(amount || 0).toLocaleString("id-ID");
};

export function playOrderNotificationSound(): boolean {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return false;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = "sine";
    osc2.type = "triangle";
    osc1.frequency.setValueAtTime(587.33, now);
    osc1.frequency.setValueAtTime(880, now + 0.14);
    osc2.frequency.setValueAtTime(293.66, now);
    osc2.frequency.setValueAtTime(440, now + 0.14);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.55);
    osc2.stop(now + 0.55);
    return true;
  } catch {
    return false;
  }
}

const defaultHost =
  typeof window !== "undefined" ? window.location.hostname || "localhost" : "localhost";
const isLocalDev =
  import.meta.env.DEV ||
  defaultHost === "localhost" ||
  defaultHost === "127.0.0.1" ||
  /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[0-1])\./.test(defaultHost);
const API_BASE_URL =
  import.meta.env.VITE_API_URL || (isLocalDev ? `http://${defaultHost}:5000/api` : "/api");

function getHeaders() {
  const token = localStorage.getItem("spc_token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE_URL}${endpoint}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      ...getHeaders(),
      ...options.headers,
    },
  });

  let data: any = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (response.status === 401 && endpoint !== "/auth/login") {
    localStorage.removeItem("spc_token");
    localStorage.removeItem("spc_user");
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("spc-auth-expired"));
      window.dispatchEvent(new CustomEvent("spc-auth-changed", { detail: null }));
    }
  }

  if (!response.ok) {
    throw new Error(data.message || `Request gagal dengan status ${response.status}`);
  }
  return data;
}

export function mapDbMenuToUi(row: any): MenuItem {
  return {
    id: row.id,
    name: row.name,
    category: (row.category_name || "Lauk") as Exclude<MenuCategory, "Semua">,
    price: Number(row.price),
    description: row.description || "",
    image: row.image_url || null,
    available: Boolean(row.is_available),
  };
}

function normalizeStatus(status: string): OrderStatus {
  if (status === "completed" || status === "done") return "done";
  if (status === "new" || status === "processing" || status === "preparing" || status === "ready") {
    return status;
  }
  return "new";
}

function normalizePaymentMethod(method?: string): PaymentMethod {
  const m = String(method || "qris").toLowerCase();
  if (m === "cash") return "Cash";
  if (m === "debit") return "Debit";
  return "QRIS";
}

export function mapDbOrderToUi(row: any): Order {
  const created = row.created_at ? new Date(row.created_at) : new Date();
  const timeStr = created.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  const rawItems = Array.isArray(row.items) ? row.items : [];

  return {
    id: row.order_number || String(row.id),
    dbId: row.id,
    table: Number(row.table_number || row.table || 1),
    customerName: row.customer_name || row.customerName || "Pelanggan",
    orderType: row.order_type || row.orderType || "dine-in",
    notes: row.notes || undefined,
    time: timeStr,
    items: rawItems.map((it: any) => ({
      menu_id: it.menu_id,
      name: it.name,
      qty: Number(it.quantity || it.qty || 1),
      price: Number(it.unit_price || it.price || 0),
      notes: it.item_notes || it.notes || undefined,
    })),
    status: normalizeStatus(row.status),
    subtotal:
      row.subtotal_amount !== undefined && row.subtotal_amount !== null
        ? Number(row.subtotal_amount)
        : undefined,
    taxAmount:
      row.tax_amount !== undefined && row.tax_amount !== null ? Number(row.tax_amount) : undefined,
    serviceAmount:
      row.service_amount !== undefined && row.service_amount !== null
        ? Number(row.service_amount)
        : undefined,
    total: Number(row.total_amount ?? row.total ?? 0),
    paymentCode: row.payment_code || `PAY-${row.order_number || String(row.id)}`,
    paymentMethod: normalizePaymentMethod(row.payment_method || row.paymentMethod),
    paymentStatus: row.payment_status === "paid" ? "paid" : "pending",
    amountPaid: row.amount_paid !== undefined ? Number(row.amount_paid) : 0,
    changeAmount: row.change_amount !== undefined ? Number(row.change_amount) : 0,
    paidAt: row.paid_at || null,
    qrisUrl: row.qris_url || null,
    qrisString: row.qris_string || null,
    qrisExpiresAt: row.qris_expires_at || null,
    gatewayMode: row.gateway_mode || "local",
    midtransOrderId: row.midtrans_order_id || null,
    midtransTransactionStatus: row.midtrans_transaction_status || null,
    referenceNumber: row.reference_number || null,
    createdAt: row.created_at || created.toISOString(),
  };
}

export const api = {
  // Auth
  async login(email: string, password: string) {
    const res = await request<{ success: boolean; token: string; user: StaffUser }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (res.token) {
      localStorage.setItem("spc_token", res.token);
      localStorage.setItem("spc_user", JSON.stringify(res.user));
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("spc-auth-changed", { detail: res.user }));
      }
    }
    return res;
  },

  async getMe() {
    const res = await request<{ success: boolean; user: StaffUser }>("/auth/me");
    if (res.user) {
      localStorage.setItem("spc_user", JSON.stringify(res.user));
    }
    return res;
  },

  getToken(): string | null {
    return localStorage.getItem("spc_token");
  },

  logout() {
    localStorage.removeItem("spc_token");
    localStorage.removeItem("spc_user");
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("spc-auth-changed", { detail: null }));
    }
  },

  getCurrentUser(): StaffUser | null {
    try {
      const raw = localStorage.getItem("spc_user");
      return raw ? (JSON.parse(raw) as StaffUser) : null;
    } catch {
      return null;
    }
  },

  // Menus & Categories
  async getCategories() {
    return request<{ success: boolean; categories: any[] }>("/menus/categories");
  },

  async getMenus(category?: string, availableOnly = false) {
    const params = new URLSearchParams();
    if (category && category !== "Semua") params.append("category", category);
    if (availableOnly) params.append("available_only", "true");
    const queryStr = params.toString() ? `?${params.toString()}` : "";
    return request<{ success: boolean; menus: any[] }>(`/menus${queryStr}`);
  },

  async createMenu(menuData: {
    name: string;
    category?: string;
    category_id?: string;
    description?: string;
    price: number;
    image_url?: string | null;
    is_available?: boolean;
  }) {
    return request<{ success: boolean; menu: any }>("/menus", {
      method: "POST",
      body: JSON.stringify(menuData),
    });
  },

  async updateMenu(
    id: string | number,
    menuData: {
      name?: string;
      category?: string;
      category_id?: string;
      description?: string;
      price?: number;
      image_url?: string | null;
      is_available?: boolean;
    }
  ) {
    return request<{ success: boolean; menu: any }>(`/menus/${id}`, {
      method: "PUT",
      body: JSON.stringify(menuData),
    });
  },

  async toggleMenuAvailability(id: string | number) {
    return request<{ success: boolean; menu: any }>(`/menus/${id}/toggle`, {
      method: "PATCH",
    });
  },

  async deleteMenu(id: string | number) {
    return request<{ success: boolean; message: string }>(`/menus/${id}`, {
      method: "DELETE",
    });
  },

  // Tables & QR Sessions
  async getTables(): Promise<{ success: boolean; tables: TableInfo[] }> {
    const res = await request<{ success: boolean; tables: any[] }>("/tables");
    return {
      success: true,
      tables: (res.tables || []).map((t) => ({
        id: String(t.id),
        table_number: Number(t.table_number),
        qr_token: String(t.qr_token || `spc-m${t.table_number}`),
        qr_code_url: t.qr_code_url || `/order/${t.qr_token || `spc-m${t.table_number}`}`,
        status: t.status === "occupied" ? "occupied" : "available",
        session_expires_at: t.session_expires_at || null,
        has_active_session: Boolean(t.has_active_session),
        active_orders_count: Number(t.active_orders_count || 0),
      })),
    };
  },

  async initTableSession(payload: {
    qr_token?: string | null;
    table_number?: number | null;
    client_session_token?: string | null;
    renew?: boolean;
  }) {
    return request<{
      success: boolean;
      is_owner: boolean;
      locked_by_other: boolean;
      session_token: string | null;
      session_expires_at: string | null;
      max_duration_minutes: number;
      table: {
        id: string;
        table_number: number;
        qr_token: string;
        qr_code_url: string;
        status: "available" | "occupied";
        session_expires_at: string | null;
        active_orders: Array<{
          id: string;
          order_number: string;
          customer_name: string;
          status: string;
          total_amount: number;
          created_at: string;
        }>;
      };
    }>("/tables/session/init", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async getTableByNumber(tableNumber: number | string) {
    return request<{ success: boolean; table: any }>(`/tables/${tableNumber}`);
  },

  async regenerateTableQr(idOrTableNumber: string | number) {
    return request<{ success: boolean; message: string; table: any }>(
      `/tables/${idOrTableNumber}/regenerate-qr`,
      { method: "POST" }
    );
  },

  async regenerateAllTableQrs() {
    return request<{ success: boolean; message: string; tables: any[] }>(
      "/tables/regenerate-all-qr",
      { method: "POST" }
    );
  },

  async resetTableSession(idOrTableNumber: string | number) {
    return request<{ success: boolean; message: string; table: any }>(
      `/tables/${idOrTableNumber}/reset-session`,
      { method: "POST" }
    );
  },

  async updateTableStatus(idOrTableNumber: string | number, status: "available" | "occupied") {
    return request<{ success: boolean; table: any }>(`/tables/${idOrTableNumber}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
  },

  // Orders
  async createOrder(payload: {
    table_number?: number;
    qr_token?: string | null;
    session_token?: string | null;
    customer_name?: string;
    order_type?: "dine-in" | "takeaway";
    notes?: string;
    payment_method?: "cash" | "debit" | "qris";
    source?: "customer" | "cashier";
    items: Array<{ menu_id: string | number; name?: string; quantity: number; notes?: string }>;
  }) {
    return request<{ success: boolean; message: string; order: any }>("/orders", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async getOrders(status?: string, date?: string, tableNumber?: number) {
    const params = new URLSearchParams();
    if (status) params.append("status", status);
    if (date) params.append("date", date);
    if (tableNumber) params.append("table_number", String(tableNumber));
    const queryStr = params.toString() ? `?${params.toString()}` : "";
    return request<{ success: boolean; orders: any[] }>(`/orders${queryStr}`);
  },

  async getOrderDetail(id: string) {
    return request<{ success: boolean; order: any }>(`/orders/${id}`);
  },

  async updateOrderStatus(id: string, status: string) {
    const dbStatus = status === "done" ? "completed" : status;
    return request<{ success: boolean; message: string; order: any }>(`/orders/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: dbStatus }),
    });
  },

  // Payments & Kasir / Midtrans QRIS
  async getGatewayInfo() {
    return request<{
      success: boolean;
      gateway: {
        provider: string;
        configured: boolean;
        mode: string;
        is_production: boolean;
        qris_merchant_name: string;
        qris_nmid: string;
        simulator_url: string;
      };
    }>("/payments/gateway-info");
  },

  async getCashierSummaryToday() {
    return request<{ success: boolean; summary: CashierSummary }>("/payments/summary/today");
  },

  async lookupPaymentByCode(code: string) {
    return request<{ success: boolean; order: any }>(
      `/payments/lookup/${encodeURIComponent(code.trim())}`
    );
  },

  async createQrisPayment(order_id: string, force_refresh = false) {
    return request<{
      success: boolean;
      already_paid?: boolean;
      message: string;
      fallback_reason?: string | null;
      qris: {
        order_id: string;
        order_number: string;
        payment_code: string;
        payment_status: "paid" | "pending";
        gateway_mode: string;
        amount: number;
        qris_url: string;
        qris_string: string | null;
        qris_expires_at: string | null;
        midtrans_order_id: string | null;
        midtrans_transaction_id?: string | null;
        midtrans_transaction_status?: string | null;
        merchant_name?: string;
        nmid?: string;
        simulator_url?: string;
      };
    }>(`/payments/${encodeURIComponent(order_id)}/qris`, {
      method: "POST",
      body: JSON.stringify({ force_refresh }),
    });
  },

  async checkPaymentStatus(order_id: string) {
    return request<{
      success: boolean;
      order_id: string;
      order_number: string;
      order_status: string;
      payment_code: string;
      payment_method: string;
      payment_status: "paid" | "pending";
      amount_paid: number;
      change_amount: number;
      total_amount: number;
      paid_at: string | null;
      gateway_mode: string;
      qris_url: string | null;
      qris_string: string | null;
      qris_expires_at: string | null;
      midtrans_order_id: string | null;
      midtrans_transaction_status: string | null;
    }>(`/payments/${encodeURIComponent(order_id)}/check-status`);
  },

  async simulateQrisPayment(order_id: string) {
    return request<{ success: boolean; message: string; payment: any }>(
      `/payments/${encodeURIComponent(order_id)}/simulate-qris`,
      { method: "POST" }
    );
  },

  async processPayment(
    order_id: string,
    payment_method: "cash" | "debit" | "qris",
    amount_paid: number,
    options?: { reference_number?: string; mark_order_completed?: boolean }
  ) {
    return request<{ success: boolean; message: string; payment: any }>("/payments", {
      method: "POST",
      body: JSON.stringify({
        order_id,
        payment_method,
        amount_paid,
        reference_number: options?.reference_number,
        mark_order_completed: options?.mark_order_completed ?? true,
      }),
    });
  },

  async completePaidOrder(order_id: string) {
    return request<{ success: boolean; message: string; table_freed: boolean }>(
      `/payments/${encodeURIComponent(order_id)}/complete-order`,
      { method: "POST" }
    );
  },

  async getReceipt(order_id: string) {
    return request<{ success: boolean; receipt: ReceiptData }>(
      `/payments/${encodeURIComponent(order_id)}/receipt`
    );
  },

  // Reports
  async getReportSummary() {
    return request<{ success: boolean; summary: any }>("/reports/summary");
  },

  async getSalesChart(days = 7, startDate?: string, endDate?: string) {
    const params = new URLSearchParams();
    if (startDate && endDate) {
      params.append("start_date", startDate);
      params.append("end_date", endDate);
    } else {
      params.append("days", String(days));
    }
    return request<{ success: boolean; chartData: any[] }>(`/reports/sales-chart?${params.toString()}`);
  },

  async getBestSellers(limit = 6, startDate?: string, endDate?: string) {
    const params = new URLSearchParams();
    params.append("limit", String(limit));
    if (startDate) params.append("start_date", startDate);
    if (endDate) params.append("end_date", endDate);
    return request<{ success: boolean; bestSellers: any[] }>(`/reports/best-sellers?${params.toString()}`);
  },

  async getTransactions(startDate?: string, endDate?: string) {
    const params = new URLSearchParams();
    if (startDate) params.append("start_date", startDate);
    if (endDate) params.append("end_date", endDate);
    const queryStr = params.toString() ? `?${params.toString()}` : "";
    return request<{ success: boolean; transactions: ReportTransaction[] }>(`/reports/transactions${queryStr}`);
  },

  async getExpenses(startDate?: string, endDate?: string, category?: string) {
    const params = new URLSearchParams();
    if (startDate) params.append("start_date", startDate);
    if (endDate) params.append("end_date", endDate);
    if (category && category !== "Semua") params.append("category", category);
    const queryStr = params.toString() ? `?${params.toString()}` : "";
    return request<{ success: boolean; expenses: ExpenseItem[]; total_expenses: number }>(
      `/reports/expenses${queryStr}`
    );
  },

  async createExpense(payload: {
    description: string;
    amount: number;
    category: string;
    expense_date: string;
  }) {
    return request<{ success: boolean; message: string; expense: ExpenseItem }>("/reports/expenses", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async updateExpense(
    id: string,
    payload: {
      description: string;
      amount: number;
      category: string;
      expense_date: string;
    }
  ) {
    return request<{ success: boolean; message: string; expense: ExpenseItem }>(
      `/reports/expenses/${encodeURIComponent(id)}`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
      }
    );
  },

  async deleteExpense(id: string) {
    return request<{ success: boolean; message: string }>(
      `/reports/expenses/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
      }
    );
  },

  // Settings
  async getSettings(): Promise<{ success: boolean; settings: RestaurantSettings }> {
    try {
      const res = await request<{ success: boolean; settings: Partial<RestaurantSettings> }>(
        "/settings"
      );
      const merged: RestaurantSettings = {
        ...DEFAULT_RESTAURANT_SETTINGS,
        ...(res.settings || {}),
      };
      setCachedSettings(merged);
      return { success: true, settings: merged };
    } catch {
      return { success: true, settings: getCachedSettings() };
    }
  },

  async updateSettings(
    payload: Partial<RestaurantSettings>
  ): Promise<{ success: boolean; message: string; settings: RestaurantSettings }> {
    const res = await request<{
      success: boolean;
      message: string;
      settings: Partial<RestaurantSettings>;
    }>("/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    const saved: RestaurantSettings = {
      ...DEFAULT_RESTAURANT_SETTINGS,
      ...(res.settings || {}),
    };
    setCachedSettings(saved);
    return {
      success: true,
      message: res.message || "Pengaturan berhasil disimpan.",
      settings: saved,
    };
  },

  async resetSettings(): Promise<{
    success: boolean;
    message: string;
    settings: RestaurantSettings;
  }> {
    const res = await request<{
      success: boolean;
      message: string;
      settings: Partial<RestaurantSettings>;
    }>("/settings/reset", {
      method: "POST",
    });
    const reset: RestaurantSettings = {
      ...DEFAULT_RESTAURANT_SETTINGS,
      ...(res.settings || {}),
    };
    setCachedSettings(reset);
    return {
      success: true,
      message: res.message || "Pengaturan berhasil dikembalikan ke bawaan.",
      settings: reset,
    };
  },

  async changeAdminPassword(payload: {
    current_password?: string;
    new_password: string;
  }): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>("/settings/change-password", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  // User Management (Admin)
  async getUsers(params?: {
    role?: StaffRole | "all";
    search?: string;
  }): Promise<{ success: boolean; users: ManagedUser[] }> {
    const query = new URLSearchParams();
    if (params?.role && params.role !== "all") query.append("role", params.role);
    if (params?.search?.trim()) query.append("search", params.search.trim());
    const qs = query.toString() ? `?${query.toString()}` : "";
    return request<{ success: boolean; users: ManagedUser[] }>(`/users${qs}`);
  },

  async createUser(payload: {
    name: string;
    email: string;
    password: string;
    role: StaffRole;
  }): Promise<{ success: boolean; message: string; user: ManagedUser }> {
    return request<{ success: boolean; message: string; user: ManagedUser }>("/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async updateUser(
    id: string,
    payload: {
      name: string;
      email: string;
      role: StaffRole;
    }
  ): Promise<{ success: boolean; message: string; user: ManagedUser; token?: string }> {
    const res = await request<{
      success: boolean;
      message: string;
      user: ManagedUser;
      token?: string;
    }>(`/users/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });

    const currentUser = api.getCurrentUser();
    if (currentUser && String(currentUser.id) === String(res.user.id)) {
      if (res.token) {
        localStorage.setItem("spc_token", res.token);
      }
      const syncedUser: StaffUser = {
        id: res.user.id,
        name: res.user.name,
        email: res.user.email,
        role: res.user.role,
        created_at: res.user.created_at,
      };
      localStorage.setItem("spc_user", JSON.stringify(syncedUser));
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("spc-auth-changed", { detail: syncedUser }));
      }
    }

    return res;
  },

  async resetUserPassword(
    id: string,
    new_password: string
  ): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      `/users/${encodeURIComponent(id)}/password`,
      {
        method: "PATCH",
        body: JSON.stringify({ new_password }),
      }
    );
  },

  async deleteUser(id: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(`/users/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },
};

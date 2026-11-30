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
  paymentMethod: PaymentMethod;
  paymentStatus?: "paid" | "pending";
  createdAt: string;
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
  address: "Jl. Raya Pete Cina No. 18, Bogor, Jawa Barat",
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

const defaultHost =
  typeof window !== "undefined" ? window.location.hostname || "localhost" : "localhost";
const API_BASE_URL = import.meta.env.VITE_API_URL || `http://${defaultHost}:5000/api`;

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

  const data = await response.json();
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
    paymentMethod: normalizePaymentMethod(row.payment_method || row.paymentMethod),
    paymentStatus: row.payment_status === "paid" ? "paid" : "pending",
    createdAt: row.created_at || created.toISOString(),
  };
}

export const api = {
  // Auth
  async login(email: string, password: string) {
    const res = await request<{ success: boolean; token: string; user: any }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (res.token) {
      localStorage.setItem("spc_token", res.token);
      localStorage.setItem("spc_user", JSON.stringify(res.user));
    }
    return res;
  },

  logout() {
    localStorage.removeItem("spc_token");
    localStorage.removeItem("spc_user");
  },

  getCurrentUser() {
    const raw = localStorage.getItem("spc_user");
    return raw ? JSON.parse(raw) : null;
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

  // Payments
  async processPayment(
    order_id: string,
    payment_method: "cash" | "debit" | "qris",
    amount_paid: number
  ) {
    return request<{ success: boolean; message: string; payment: any }>("/payments", {
      method: "POST",
      body: JSON.stringify({ order_id, payment_method, amount_paid }),
    });
  },

  async getReceipt(order_id: string) {
    return request<{ success: boolean; receipt: any }>(`/payments/${order_id}/receipt`);
  },

  // Reports
  async getReportSummary() {
    return request<{ success: boolean; summary: any }>("/reports/summary");
  },

  async getSalesChart(days = 7) {
    return request<{ success: boolean; chartData: any[] }>(`/reports/sales-chart?days=${days}`);
  },

  async getBestSellers(limit = 6) {
    return request<{ success: boolean; bestSellers: any[] }>(`/reports/best-sellers?limit=${limit}`);
  },

  async getTransactions(startDate?: string, endDate?: string) {
    const params = new URLSearchParams();
    if (startDate) params.append("start_date", startDate);
    if (endDate) params.append("end_date", endDate);
    const queryStr = params.toString() ? `?${params.toString()}` : "";
    return request<{ success: boolean; transactions: any[] }>(`/reports/transactions${queryStr}`);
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
    const mergedLocal: RestaurantSettings = {
      ...getCachedSettings(),
      ...payload,
      updated_at: new Date().toISOString(),
    };
    try {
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
        ...(res.settings || mergedLocal),
      };
      setCachedSettings(saved);
      return {
        success: true,
        message: res.message || "Pengaturan berhasil disimpan.",
        settings: saved,
      };
    } catch {
      setCachedSettings(mergedLocal);
      return {
        success: true,
        message: "Pengaturan berhasil disimpan (mode penyimpanan lokal).",
        settings: mergedLocal,
      };
    }
  },

  async resetSettings(): Promise<{
    success: boolean;
    message: string;
    settings: RestaurantSettings;
  }> {
    try {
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
    } catch {
      setCachedSettings(DEFAULT_RESTAURANT_SETTINGS);
      return {
        success: true,
        message: "Pengaturan berhasil dikembalikan ke pengaturan awal.",
        settings: { ...DEFAULT_RESTAURANT_SETTINGS },
      };
    }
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
};

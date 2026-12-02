import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  ShoppingBag,
  UtensilsCrossed,
  Tag,
  BarChart3,
  Users,
  Settings,
  ChevronRight,
  LogOut,
  QrCode,
  RefreshCw,
  Unlock,
  ExternalLink,
  Copy,
  Check,
  Timer,
  LayoutGrid,
  X,
  CreditCard,
} from "lucide-react";
import Dashboard from "./Dashboard";
import SalesReport from "./SalesReport";
import MenuManagement from "./MenuManagement";
import OrderDetail from "./OrderDetail";
import SettingsPage from "./SettingsPage";
import CashierPage from "./CashierPage";
import {
  api,
  formatRp,
  getCachedSettings,
  mapDbOrderToUi,
  type Order,
  type RestaurantSettings,
  type TableInfo,
} from "../lib/api";

type AdminPage =
  | "dashboard"
  | "cashier"
  | "orders"
  | "tables"
  | "menu"
  | "categories"
  | "report"
  | "users"
  | "settings";

const NAV_ITEMS: {
  id: AdminPage;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "cashier", label: "Kasir & Pembayaran", icon: CreditCard },
  { id: "orders", label: "Pesanan", icon: ShoppingBag },
  { id: "tables", label: "Meja & QR Code", icon: QrCode },
  { id: "menu", label: "Menu", icon: UtensilsCrossed },
  { id: "categories", label: "Kategori", icon: Tag },
  { id: "report", label: "Laporan Penjualan", icon: BarChart3 },
  { id: "users", label: "Pengguna", icon: Users },
  { id: "settings", label: "Pengaturan", icon: Settings },
];

const STATUS_COLORS: Record<string, string> = {
  new: "bg-gold/15 text-gold",
  processing: "bg-blue-100 text-blue-700",
  preparing: "bg-wood/15 text-wood",
  ready: "bg-success/15 text-success",
  done: "bg-dark/10 text-dark/50",
};

const STATUS_LABEL: Record<string, string> = {
  new: "Baru",
  processing: "Diproses",
  preparing: "Disiapkan",
  ready: "Siap",
  done: "Selesai",
};

function OrdersPage({ onViewOrder }: { onViewOrder: (id: string) => void }) {
  const [orderList, setOrderList] = useState<Order[]>([]);

  useEffect(() => {
    let active = true;
    api
      .getOrders()
      .then((res) => {
        if (active && Array.isArray(res.orders)) {
          setOrderList(res.orders.map(mapDbOrderToUi));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="h-full overflow-y-auto bg-beige px-4 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-dark font-serif">Pesanan</h1>
        <p className="text-dark/50 text-xs sm:text-sm mt-0.5">{orderList.length} pesanan tercatat</p>
      </div>
      <div className="bg-white rounded-2xl border border-beige-dark overflow-hidden">
        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-beige-dark/60">
          {orderList.length === 0 ? (
            <div className="p-8 text-center text-xs text-dark/40">Belum ada pesanan tercatat</div>
          ) : (
            orderList.map((order: Order) => (
              <div
                key={order.id}
                onClick={() => onViewOrder(order.id)}
                className="p-4 hover:bg-beige/30 active:bg-beige/50 transition-colors cursor-pointer space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-dark text-sm truncate">{order.id}</span>
                    <span className="text-xs font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-md shrink-0">
                      Meja {order.table}
                    </span>
                  </div>
                  <span
                    className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full shrink-0 ${STATUS_COLORS[order.status]}`}
                  >
                    {STATUS_LABEL[order.status]}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-dark/60">
                  <span>
                    {order.time} · {order.items.reduce((a, i) => a + i.qty, 0)} item
                  </span>
                  <span className="bg-beige text-dark/70 font-medium px-2 py-0.5 rounded-md">
                    {order.paymentMethod}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-beige-dark/40">
                  <span className="font-bold text-dark text-sm">{formatRp(order.total)}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onViewOrder(order.id);
                    }}
                    className="text-xs text-primary font-semibold inline-flex items-center gap-1"
                  >
                    Lihat Detail
                    <ChevronRight size={13} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop & Tablet Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-beige/60">
                {["ID Pesanan", "Meja", "Waktu", "Item", "Total", "Pembayaran", "Status", ""].map(
                  (h) => (
                    <th
                      key={h}
                      className="px-5 py-3 text-left text-xs font-semibold text-dark/40 uppercase tracking-wide whitespace-nowrap"
                    >
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody>
              {orderList.map((order: Order) => (
                <tr
                  key={order.id}
                  className="border-t border-beige-dark/50 hover:bg-beige/30 transition-colors"
                >
                  <td className="px-5 py-3.5 font-semibold text-dark whitespace-nowrap">
                    {order.id}
                  </td>
                  <td className="px-5 py-3.5 text-dark/70 whitespace-nowrap">Meja {order.table}</td>
                  <td className="px-5 py-3.5 text-dark/50 whitespace-nowrap">{order.time}</td>
                  <td className="px-5 py-3.5 text-dark/60 whitespace-nowrap">
                    {order.items.reduce((a, i) => a + i.qty, 0)} item
                  </td>
                  <td className="px-5 py-3.5 font-semibold text-dark whitespace-nowrap">
                    {formatRp(order.total)}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs bg-beige text-dark/60 font-medium px-2 py-1 rounded-lg">
                        {order.paymentMethod === "Cash" ? "Tunai" : order.paymentMethod}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${
                          order.paymentStatus === "paid"
                            ? "bg-success/15 text-success"
                            : "bg-gold/15 text-wood"
                        }`}
                      >
                        {order.paymentStatus === "paid" ? "Lunas" : "Belum Bayar"}
                      </span>
                    </div>
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap ${STATUS_COLORS[order.status]}`}
                    >
                      {STATUS_LABEL[order.status]}
                    </span>
                  </td>
                  <td className="px-5 py-3.5">
                    <button
                      onClick={() => onViewOrder(order.id)}
                      className="text-xs text-primary font-semibold hover:underline"
                    >
                      Detail
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function CategoriesPage() {
  const [cats, setCats] = useState<Array<{ id: string; name: string; slug: string; sort_order: number }>>([]);

  useEffect(() => {
    api
      .getCategories()
      .then((res) => {
        if (Array.isArray(res.categories)) setCats(res.categories);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="h-full overflow-y-auto bg-beige px-4 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-dark font-serif">Kategori Menu</h1>
        <p className="text-dark/50 text-xs sm:text-sm mt-0.5">{cats.length} kategori terdaftar di database</p>
      </div>
      <div className="bg-white rounded-2xl border border-beige-dark overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-beige/60 text-left">
                {["Urutan", "Nama Kategori", "Slug"].map((h) => (
                  <th key={h} className="px-4 sm:px-5 py-3 text-xs font-semibold text-dark/40 uppercase tracking-wide whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cats.map((c) => (
                <tr key={c.id} className="border-t border-beige-dark/50">
                  <td className="px-4 sm:px-5 py-3.5 font-semibold text-dark">{c.sort_order}</td>
                  <td className="px-4 sm:px-5 py-3.5 font-semibold text-primary">{c.name}</td>
                  <td className="px-4 sm:px-5 py-3.5 text-dark/60 font-mono text-xs">{c.slug}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function TablesQrPage({ settings }: { settings: RestaurantSettings }) {
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | number | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [message, setMessage] = useState<string | null>(null);

  const loadTables = useCallback(async () => {
    try {
      const res = await api.getTables();
      if (Array.isArray(res.tables)) {
        setTables(res.tables);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTables();
    const refreshMs = Math.max(2000, (settings.auto_refresh_seconds || 4) * 1000);
    const pollIv = setInterval(loadTables, refreshMs);
    const clockIv = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearInterval(pollIv);
      clearInterval(clockIv);
    };
  }, [loadTables, settings.auto_refresh_seconds]);

  const handleRegenerateQr = async (tableNumber: number) => {
    setBusyId(`qr-${tableNumber}`);
    setMessage(null);
    try {
      const res = await api.regenerateTableQr(tableNumber);
      setMessage(res.message || `QR Meja ${tableNumber} berhasil diacak ulang.`);
      await loadTables();
    } catch (err: any) {
      setMessage(err?.message || "Gagal mengacak QR meja.");
    } finally {
      setBusyId(null);
    }
  };

  const handleRegenerateAll = async () => {
    setBusyId("all");
    setMessage(null);
    try {
      const res = await api.regenerateAllTableQrs();
      setMessage(res.message || "Seluruh QR Code meja berhasil diacak ulang.");
      await loadTables();
    } catch (err: any) {
      setMessage(err?.message || "Gagal mengacak seluruh QR meja.");
    } finally {
      setBusyId(null);
    }
  };

  const handleResetSession = async (tableNumber: number) => {
    setBusyId(`reset-${tableNumber}`);
    setMessage(null);
    try {
      const res = await api.resetTableSession(tableNumber);
      setMessage(res.message || `Sesi Meja ${tableNumber} berhasil dibuka kembali.`);
      await loadTables();
    } catch (err: any) {
      setMessage(err?.message || "Gagal mereset sesi meja.");
    } finally {
      setBusyId(null);
    }
  };

  const formatRemaining = (expiresAt: string | null) => {
    if (!expiresAt) return null;
    const diffSec = Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000);
    if (diffSec <= 0) return "Habis";
    const mins = Math.floor(diffSec / 60);
    const secs = diffSec % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  const occupiedCount = tables.filter(
    (t) => t.status === "occupied" || t.has_active_session || t.active_orders_count > 0
  ).length;

  return (
    <div className="h-full overflow-y-auto bg-beige px-4 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-dark font-serif">
            Manajemen Meja, Token QR Acak & Sesi Pemesanan
          </h1>
          <p className="text-dark/50 text-xs sm:text-sm mt-0.5">
            Setiap meja memiliki kode QR unik acak & batas waktu sesi{" "}
            {settings.session_duration_minutes} menit untuk mencegah tabrakan pesanan antar meja
          </p>
        </div>
        <button
          onClick={handleRegenerateAll}
          disabled={busyId === "all"}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-primary text-white text-xs font-semibold px-4 py-2.5 rounded-xl hover:bg-primary-deep transition-colors shadow-sm disabled:opacity-50"
        >
          <RefreshCw size={14} className={busyId === "all" ? "animate-spin" : ""} />
          Acak Ulang Semua QR Meja
        </button>
      </div>

      {/* Ringkasan Status Meja */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="bg-white rounded-2xl border border-beige-dark p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs text-dark/40 font-semibold uppercase truncate">
            Total Meja
          </p>
          <p className="text-base sm:text-2xl font-bold text-dark mt-1">{tables.length} Meja</p>
        </div>
        <div className="bg-white rounded-2xl border border-beige-dark p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs text-dark/40 font-semibold uppercase truncate">
            Tersedia
          </p>
          <p className="text-base sm:text-2xl font-bold text-success mt-1">
            {Math.max(0, tables.length - occupiedCount)} Meja
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-beige-dark p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs text-dark/40 font-semibold uppercase truncate">
            Terkunci / Aktif
          </p>
          <p className="text-base sm:text-2xl font-bold text-wood mt-1">{occupiedCount} Meja</p>
        </div>
      </div>

      {message && (
        <div className="bg-primary/10 border border-primary/20 text-primary text-xs font-semibold px-4 py-3 rounded-xl flex items-center justify-between gap-2">
          <span>{message}</span>
          <button onClick={() => setMessage(null)} className="text-primary/60 hover:text-primary shrink-0">
            ✕
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-beige-dark p-10 text-center text-sm text-dark/40">
          Memuat daftar meja & QR Code...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
          {tables.map((t) => {
            const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:8443";
            const qrPath = `/order/${encodeURIComponent(t.qr_token)}`;
            const fullUrl = `${origin}${qrPath}`;
            const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=8&data=${encodeURIComponent(
              fullUrl
            )}`;
            const remaining = formatRemaining(t.session_expires_at);
            const isOccupied =
              t.status === "occupied" ||
              t.has_active_session ||
              t.active_orders_count > 0;

            return (
              <div
                key={t.id}
                className="bg-white rounded-2xl border border-beige-dark p-4 flex flex-col justify-between space-y-3 shadow-sm"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-base font-bold text-dark">Meja {t.table_number}</span>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                        isOccupied
                          ? "bg-gold/15 text-wood"
                          : "bg-success/15 text-success"
                      }`}
                    >
                      {isOccupied ? "Sedang Digunakan" : "Tersedia"}
                    </span>
                  </div>

                  {/* Visual QR & Link URL */}
                  <div className="mt-3 flex items-center gap-3 bg-beige/60 rounded-xl p-2.5 border border-beige-dark/60">
                    <img
                      src={qrImgUrl}
                      alt={`QR Meja ${t.table_number}`}
                      className="w-16 h-16 rounded-lg bg-white p-1 border border-beige-dark shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-xs font-bold text-dark">
                        QR Pemesanan Meja {t.table_number}
                      </p>
                      <p className="text-[11px] text-dark/50 leading-tight">
                        Scan atau buka tautan unik untuk memesan dari meja ini
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <button
                          onClick={() => {
                            navigator.clipboard?.writeText(fullUrl);
                            setCopiedId(t.id);
                            setTimeout(() => setCopiedId(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-dark/60 hover:text-primary bg-white px-2 py-1 rounded-lg border border-beige-dark"
                        >
                          {copiedId === t.id ? <Check size={11} /> : <Copy size={11} />}
                          {copiedId === t.id ? "Tersalin" : "Salin URL"}
                        </button>
                        <a
                          href={qrPath}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary bg-primary/10 px-2 py-1 rounded-lg hover:bg-primary/15"
                        >
                          <ExternalLink size={11} />
                          Buka URL
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Info Sesi & Pesanan Aktif */}
                  <div className="mt-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-dark/60">
                      <span>Pesanan Aktif:</span>
                      <strong className="text-dark">{t.active_orders_count} pesanan</strong>
                    </div>
                    <div className="flex items-center justify-between text-dark/60">
                      <span className="flex items-center gap-1">
                        <Timer size={12} />
                        Timer Sesi (Maks {settings.session_duration_minutes}m):
                      </span>
                      <span
                        className={`font-mono font-bold ${
                          remaining && remaining !== "Habis" ? "text-primary" : "text-dark/40"
                        }`}
                      >
                        {remaining || "Tidak aktif"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Tombol Aksi Admin/Kasir */}
                <div className="pt-2 border-t border-beige-dark/60 grid grid-cols-2 gap-2">
                  <button
                    onClick={() => handleRegenerateQr(t.table_number)}
                    disabled={busyId === `qr-${t.table_number}`}
                    className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-dark/70 hover:text-primary bg-beige hover:bg-primary/10 py-2 px-2.5 rounded-xl transition-colors disabled:opacity-50"
                  >
                    <RefreshCw
                      size={12}
                      className={busyId === `qr-${t.table_number}` ? "animate-spin" : ""}
                    />
                    Acak QR
                  </button>
                  <button
                    onClick={() => handleResetSession(t.table_number)}
                    disabled={busyId === `reset-${t.table_number}`}
                    className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-wood bg-gold/15 hover:bg-gold/25 py-2 px-2.5 rounded-xl transition-colors disabled:opacity-50"
                  >
                    <Unlock size={12} />
                    Reset Sesi
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ComingSoon({ title }: { title: string }) {
  return (
    <div className="h-full flex flex-col items-center justify-center bg-beige gap-4 text-center px-6">
      <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center">
        <Settings size={28} className="text-primary/40" />
      </div>
      <h2 className="text-xl font-bold text-dark">{title}</h2>
      <p className="text-dark/40 text-sm max-w-xs">
        Halaman ini sedang dalam pengembangan dan akan segera tersedia.
      </p>
    </div>
  );
}

const MOBILE_BOTTOM_NAV: {
  id: AdminPage;
  shortLabel: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  tabletOnly?: boolean;
}[] = [
  { id: "dashboard", shortLabel: "Dashboard", icon: LayoutDashboard },
  { id: "cashier", shortLabel: "Kasir", icon: CreditCard },
  { id: "orders", shortLabel: "Pesanan", icon: ShoppingBag },
  { id: "tables", shortLabel: "Meja QR", icon: QrCode },
  { id: "menu", shortLabel: "Menu", icon: UtensilsCrossed, tabletOnly: true },
  { id: "report", shortLabel: "Laporan", icon: BarChart3, tabletOnly: true },
];

const MORE_SHEET_ITEMS: {
  id: AdminPage;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  { id: "menu", label: "Menu", icon: UtensilsCrossed },
  { id: "categories", label: "Kategori", icon: Tag },
  { id: "report", label: "Laporan", icon: BarChart3 },
  { id: "users", label: "Pengguna", icon: Users },
  { id: "settings", label: "Pengaturan", icon: Settings },
];

export default function AdminLayout() {
  const navigate = useNavigate();
  const [page, setPage] = useState<AdminPage>("dashboard");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState<boolean>(false);
  const [settings, setSettings] = useState<RestaurantSettings>(() => getCachedSettings());
  const currentUser = api.getCurrentUser();

  const handleLogout = () => {
    setMoreMenuOpen(false);
    api.logout();
    navigate("/login", { replace: true });
  };

  useEffect(() => {
    api
      .getSettings()
      .then((res) => {
        if (res.settings) setSettings(res.settings);
      })
      .catch(() => {});

    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<RestaurantSettings>).detail;
      if (detail) setSettings(detail);
    };
    window.addEventListener("spc-settings-updated", onUpdated);
    return () => window.removeEventListener("spc-settings-updated", onUpdated);
  }, []);

  const handleViewOrder = (id: string) => setSelectedOrderId(id);
  const handleBack = () => setSelectedOrderId(null);

  const handleSelectNav = (targetPage: AdminPage) => {
    setPage(targetPage);
    setSelectedOrderId(null);
    setMoreMenuOpen(false);
  };

  const displayName = currentUser?.name || settings.admin_display_name || "Pemilik Saung";
  const adminInitials = displayName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  const activeNavLabel = selectedOrderId
    ? "Detail Pesanan"
    : NAV_ITEMS.find((i) => i.id === page)?.label || "Dashboard";

  const isAlwaysMoreActive =
    !selectedOrderId && ["categories", "users", "settings"].includes(page);
  const isMobileOnlyMoreActive = !selectedOrderId && ["menu", "report"].includes(page);

  const renderContent = () => {
    if (selectedOrderId) {
      return <OrderDetail orderId={selectedOrderId} onBack={handleBack} />;
    }
    switch (page) {
      case "dashboard":
        return <Dashboard onViewOrder={handleViewOrder} />;
      case "cashier":
        return <CashierPage standalone={false} />;
      case "orders":
        return <OrdersPage onViewOrder={handleViewOrder} />;
      case "tables":
        return <TablesQrPage settings={settings} />;
      case "menu":
        return <MenuManagement />;
      case "report":
        return <SalesReport />;
      case "categories":
        return <CategoriesPage />;
      case "users":
        return <ComingSoon title="Manajemen Pengguna" />;
      case "settings":
        return <SettingsPage onSettingsSaved={setSettings} />;
    }
  };

  return (
    <div className="h-full flex flex-col lg:flex-row overflow-hidden bg-beige">
      {/* Clean Mobile & Tablet Top Header (< lg) — tanpa burger kiri atas */}
      <header className="lg:hidden bg-primary-deep text-white px-4 py-2.5 flex items-center justify-between gap-3 shrink-0 border-b border-white/10 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center shrink-0">
            <UtensilsCrossed size={15} className="text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-white font-bold text-sm leading-tight truncate">
              {settings.restaurant_name || "Saung Pete Cina"}
            </p>
            <p className="text-soft-green text-[11px] font-medium leading-tight truncate">
              {activeNavLabel}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMoreMenuOpen((prev) => !prev)}
          title="Akun & Menu Lainnya"
          aria-label="Akun & Menu Lainnya"
          className="flex items-center gap-2 p-1 sm:pl-1 sm:pr-3 sm:py-1 rounded-full bg-white/10 hover:bg-white/15 transition-colors shrink-0"
        >
          <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center">
            <span className="text-white text-[11px] font-bold">{adminInitials || "SP"}</span>
          </div>
          <span className="hidden sm:inline text-xs font-medium text-white/90 max-w-[100px] truncate">
            {displayName.split(" ")[0]}
          </span>
        </button>
      </header>

      {/* Desktop Persistent Sidebar (lg+) */}
      <aside className="hidden lg:flex w-60 bg-primary-deep flex-col shrink-0">
        {/* Logo */}
        <div className="px-5 pt-6 pb-5 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center shrink-0">
              <UtensilsCrossed size={18} className="text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-white font-bold text-sm leading-tight truncate">
                {settings.restaurant_name || "Saung Pete Cina"}
              </p>
              <p className="text-soft-green text-[10px] font-medium">Admin Panel</p>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 overflow-y-auto">
          <p className="text-white/25 text-[10px] font-semibold uppercase tracking-widest px-3 mb-2">
            Menu Utama
          </p>
          <div className="space-y-0.5">
            {NAV_ITEMS.map((item) => {
              const active = page === item.id && !selectedOrderId;
              return (
                <button
                  key={item.id}
                  onClick={() => handleSelectNav(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all group ${
                    active
                      ? "bg-primary text-white"
                      : "text-white/50 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <item.icon
                    size={17}
                    className={active ? "text-white" : "text-white/40 group-hover:text-white"}
                  />
                  <span className="text-sm font-medium flex-1">{item.label}</span>
                  {active && <ChevronRight size={14} className="text-white/40" />}
                </button>
              );
            })}
          </div>
        </nav>

        {/* User */}
        <div className="px-3 pb-4 border-t border-white/10 pt-4">
          <div className="flex items-center gap-3 px-3 py-2.5">
            <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center shrink-0">
              <span className="text-white text-xs font-bold">{adminInitials || "SP"}</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white text-xs font-semibold leading-tight truncate">
                {displayName}
              </p>
              <p className="text-white/40 text-[10px] truncate">
                {currentUser?.email || settings.admin_role_label || "Admin Restoran"}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Keluar (Logout)"
              aria-label="Keluar (Logout)"
              className="w-8 h-8 rounded-lg hover:bg-danger/80 text-white/50 hover:text-white flex items-center justify-center transition-colors"
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-hidden">{renderContent()}</div>

      {/* Bottom Sheet: Menu Lainnya & Akun (< lg) */}
      {moreMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex flex-col justify-end">
          <div
            onClick={() => setMoreMenuOpen(false)}
            className="absolute inset-0 bg-dark/45 backdrop-blur-xs transition-opacity"
          />
          <div className="relative bg-white rounded-t-3xl border-t border-beige-dark shadow-2xl w-full max-w-xl mx-auto px-5 pt-3 pb-5 space-y-4">
            {/* Drag Handle */}
            <div className="w-10 h-1 rounded-full bg-dark/15 mx-auto" />

            {/* Sheet Header */}
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-dark">Menu Lainnya</h2>
                <p className="text-xs text-dark/45">Kelola fitur tambahan & akun admin</p>
              </div>
              <button
                type="button"
                onClick={() => setMoreMenuOpen(false)}
                aria-label="Tutup Menu Lainnya"
                className="w-8 h-8 rounded-xl bg-beige text-dark/60 hover:text-dark flex items-center justify-center transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            {/* Grid Navigasi Tambahan */}
            <div className="grid grid-cols-3 gap-2.5">
              {MORE_SHEET_ITEMS.map((item) => {
                const active = page === item.id && !selectedOrderId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`flex flex-col items-center justify-center gap-2 p-3.5 rounded-2xl border transition-all ${
                      active
                        ? "bg-primary text-white border-primary shadow-sm"
                        : "bg-beige/60 text-dark/75 border-beige-dark hover:border-primary/40"
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                        active ? "bg-white/15 text-white" : "bg-white text-primary shadow-xs"
                      }`}
                    >
                      <item.icon size={18} />
                    </div>
                    <span className="text-xs font-semibold leading-tight text-center">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Profil Admin & Logout */}
            <div className="pt-3 border-t border-beige-dark flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-primary flex items-center justify-center shrink-0">
                  <span className="text-white text-xs font-bold">{adminInitials || "SP"}</span>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-dark leading-tight truncate">
                    {displayName}
                  </p>
                  <p className="text-[11px] text-dark/50 truncate">
                    {currentUser?.email || settings.admin_role_label || "Admin Restoran"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-danger/10 text-danger hover:bg-danger hover:text-white text-xs font-bold transition-colors shrink-0"
              >
                <LogOut size={14} />
                Keluar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Optimized Mobile & Tablet Bottom Navbar (< lg) */}
      <nav
        aria-label="Navigasi Utama Admin"
        className="lg:hidden bg-white/95 backdrop-blur-md border-t border-beige-dark shadow-[0_-2px_12px_rgba(37,37,37,0.04)] shrink-0 z-30"
      >
        <div className="grid grid-cols-5 md:grid-cols-7 max-w-2xl mx-auto px-1">
          {MOBILE_BOTTOM_NAV.map((item) => {
            const active = page === item.id && !selectedOrderId && !moreMenuOpen;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`${
                  item.tabletOnly ? "hidden md:flex" : "flex"
                } relative flex-col items-center justify-center gap-1 py-2 px-1 transition-colors ${
                  active ? "text-primary" : "text-dark/45 hover:text-dark/75"
                }`}
              >
                {active && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-primary" />
                )}
                <span
                  className={`flex items-center justify-center w-10 h-7 rounded-full transition-colors ${
                    active ? "bg-primary/12" : "bg-transparent"
                  }`}
                >
                  <item.icon size={18} className={active ? "text-primary" : "text-current"} />
                </span>
                <span className={`text-[10px] leading-none truncate max-w-full ${active ? "font-bold" : "font-medium"}`}>
                  {item.shortLabel}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreMenuOpen((prev) => !prev)}
            className={`relative flex flex-col items-center justify-center gap-1 py-2 px-1 transition-colors ${
              moreMenuOpen || isAlwaysMoreActive
                ? "text-primary"
                : isMobileOnlyMoreActive
                ? "max-md:text-primary text-dark/45 hover:text-dark/75"
                : "text-dark/45 hover:text-dark/75"
            }`}
          >
            {(moreMenuOpen || isAlwaysMoreActive) && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-primary" />
            )}
            {!moreMenuOpen && !isAlwaysMoreActive && isMobileOnlyMoreActive && (
              <span className="md:hidden absolute top-0 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-primary" />
            )}
            <span
              className={`flex items-center justify-center w-10 h-7 rounded-full transition-colors ${
                moreMenuOpen || isAlwaysMoreActive
                  ? "bg-primary/12"
                  : isMobileOnlyMoreActive
                  ? "max-md:bg-primary/12 bg-transparent"
                  : "bg-transparent"
              }`}
            >
              <LayoutGrid size={18} />
            </span>
            <span
              className={`text-[10px] leading-none truncate max-w-full ${
                moreMenuOpen || isAlwaysMoreActive
                  ? "font-bold"
                  : isMobileOnlyMoreActive
                  ? "max-md:font-bold font-medium"
                  : "font-medium"
              }`}
            >
              Lainnya
            </span>
          </button>
        </div>
      </nav>
    </div>
  );
}

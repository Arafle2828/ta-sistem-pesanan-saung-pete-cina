import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  QrCode,
  Banknote,
  CreditCard,
  Search,
  RefreshCw,
  CheckCircle2,
  Clock,
  Printer,
  Plus,
  Minus,
  ShoppingCart,
  UtensilsCrossed,
  ChefHat,
  LayoutDashboard,
  User,
  LogIn,
  LogOut,
  X,
  ScanLine,
  Sparkles,
  ExternalLink,
  Unlock,
  AlertCircle,
} from "lucide-react";
import {
  api,
  CATEGORIES,
  formatRp,
  getCachedSettings,
  mapDbMenuToUi,
  mapDbOrderToUi,
  playOrderNotificationSound,
  type CashierSummary,
  type MenuCategory,
  type MenuItem,
  type Order,
  type RestaurantSettings,
  type TableInfo,
} from "../lib/api";
import ReceiptModal from "../components/ReceiptModal";
import QrScannerModal from "../components/QrScannerModal";

const KITCHEN_STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  new: { label: "Baru", cls: "bg-gold/15 text-wood" },
  processing: { label: "Diproses", cls: "bg-blue-100 text-blue-700" },
  preparing: { label: "Dimasak", cls: "bg-wood/15 text-wood" },
  ready: { label: "Siap Saji", cls: "bg-success/15 text-success" },
  done: { label: "Selesai", cls: "bg-dark/10 text-dark/60" },
};

const QUICK_CASH_AMOUNTS = [20000, 50000, 100000, 150000, 200000];

interface CashierPageProps {
  standalone?: boolean;
}

export default function CashierPage({ standalone = false }: CashierPageProps) {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [summary, setSummary] = useState<CashierSummary | null>(null);
  const [gatewayMode, setGatewayMode] = useState<string>("simulation");
  const [settings, setSettings] = useState<RestaurantSettings>(() => getCachedSettings());

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"unpaid" | "paid_active" | "history">("unpaid");
  const [methodFilter, setMethodFilter] = useState<"all" | "Cash" | "QRIS" | "Debit">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  // Payment panel state
  const [payMethod, setPayMethod] = useState<"cash" | "qris" | "debit">("cash");
  const [cashReceived, setCashReceived] = useState<string>("");
  const [debitRef, setDebitRef] = useState<string>("");
  const [markOrderCompleted, setMarkOrderCompleted] = useState<boolean>(true);
  const [processingPay, setProcessingPay] = useState(false);
  const [qrisBusy, setQrisBusy] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Modals
  const [scannerOpen, setScannerOpen] = useState(false);
  const [receiptOrderId, setReceiptOrderId] = useState<string | null>(null);
  const [posOpen, setPosOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);

  // POS manual walk-in order state
  const [posCategory, setPosCategory] = useState<MenuCategory>("Semua");
  const [posSearch, setPosSearch] = useState("");
  const [posCart, setPosCart] = useState<Array<{ item: MenuItem; qty: number }>>([]);
  const [posOrderType, setPosOrderType] = useState<"dine-in" | "takeaway">("dine-in");
  const [posTableNum, setPosTableNum] = useState<number>(1);
  const [posCustomerName, setPosCustomerName] = useState("");
  const [posNotes, setPosNotes] = useState("");
  const [posPayMethod, setPosPayMethod] = useState<"cash" | "qris" | "debit">("cash");
  const [posSubmitting, setPosSubmitting] = useState(false);

  // Optional cashier account login state
  const [currentUser, setCurrentUser] = useState<any>(() => api.getCurrentUser());
  const [loginEmail, setLoginEmail] = useState("kasir@saungpetecina.com");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const seenOrderIdsRef = useRef<Set<string> | null>(null);
  const soundEnabledRef = useRef<boolean>(settings.sound_notification);
  soundEnabledRef.current = settings.sound_notification;

  const loadData = useCallback(async () => {
    try {
      const [ordRes, sumRes, tblRes] = await Promise.all([
        api.getOrders(),
        api.getCashierSummaryToday().catch(() => null),
        api.getTables().catch(() => null),
      ]);
      if (Array.isArray(ordRes.orders)) {
        const mapped = ordRes.orders.map(mapDbOrderToUi);
        if (seenOrderIdsRef.current === null) {
          seenOrderIdsRef.current = new Set(mapped.map((o) => o.id));
        } else {
          const hasNewIncoming = mapped.some(
            (o) => !seenOrderIdsRef.current!.has(o.id) && o.status !== "done"
          );
          mapped.forEach((o) => seenOrderIdsRef.current!.add(o.id));
          if (hasNewIncoming && soundEnabledRef.current) {
            playOrderNotificationSound();
          }
        }
        setOrders(mapped);
      }
      if (sumRes?.summary) {
        setSummary(sumRes.summary);
      }
      if (tblRes?.tables) {
        setTables(tblRes.tables);
      }
    } catch {
      // ignore polling error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    api
      .getSettings()
      .then((r) => {
        if (r.settings) setSettings(r.settings);
      })
      .catch(() => {});
    api
      .getGatewayInfo()
      .then((r) => {
        if (r.gateway?.mode) setGatewayMode(r.gateway.mode);
      })
      .catch(() => {});
    api
      .getMenus(undefined, true)
      .then((r) => {
        if (Array.isArray(r.menus)) setMenus(r.menus.map(mapDbMenuToUi));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadData();
    const refreshMs = Math.max(5000, (settings.auto_refresh_seconds || 5) * 1000);
    const iv = setInterval(loadData, refreshMs);
    return () => clearInterval(iv);
  }, [loadData, settings.auto_refresh_seconds]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId || o.dbId === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  // Sinkronkan form kasir saat pesanan yang dipilih berubah
  useEffect(() => {
    if (!selectedOrder) return;
    const m = selectedOrder.paymentMethod.toLowerCase();
    if (m === "cash" || m === "qris" || m === "debit") {
      setPayMethod(m);
    }
    setCashReceived(String(Math.round(selectedOrder.total || 0)));
    setDebitRef(selectedOrder.referenceNumber || "");
    // Jika makanan sudah siap/selesai, default selesaikan pesanan + bebaskan meja saat bayar
    // Jika masih baru/dimasak (bayar di depan), kasir tetap bisa memilih selesai otomatis atau lanjut masak
    setMarkOrderCompleted(selectedOrder.status === "ready" || selectedOrder.status === "done");
  }, [selectedOrder?.id]);

  // Tab lists
  const unpaidOrders = useMemo(
    () => orders.filter((o) => o.paymentStatus !== "paid"),
    [orders]
  );
  const paidActiveOrders = useMemo(
    () => orders.filter((o) => o.paymentStatus === "paid" && o.status !== "done"),
    [orders]
  );
  const historyOrders = useMemo(
    () => orders.filter((o) => o.paymentStatus === "paid"),
    [orders]
  );

  const displayedOrders = useMemo(() => {
    const base =
      activeTab === "unpaid"
        ? unpaidOrders
        : activeTab === "paid_active"
        ? paidActiveOrders
        : historyOrders;

    const q = searchQuery.trim().toLowerCase();
    return base.filter((o) => {
      if (activeTab === "unpaid" && methodFilter !== "all" && o.paymentMethod !== methodFilter) {
        return false;
      }
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        (o.paymentCode || "").toLowerCase().includes(q) ||
        (o.customerName || "").toLowerCase().includes(q) ||
        `meja ${o.table}`.includes(q) ||
        String(o.table) === q
      );
    });
  }, [activeTab, unpaidOrders, paidActiveOrders, historyOrders, methodFilter, searchQuery]);

  // Handler Scan QR Pembayaran Pelanggan
  const handleQrScanned = useCallback(
    async (rawCode: string) => {
      setScannerOpen(false);
      try {
        const res = await api.lookupPaymentByCode(rawCode);
        if (res.order) {
          const mapped = mapDbOrderToUi(res.order);
          setOrders((prev) => {
            const exists = prev.some((o) => o.id === mapped.id);
            return exists ? prev.map((o) => (o.id === mapped.id ? mapped : o)) : [mapped, ...prev];
          });
          setSelectedOrderId(mapped.id);
          setActiveTab(mapped.paymentStatus === "paid" ? "history" : "unpaid");
          showToast(
            "success",
            `Tagihan ${mapped.id} (Meja ${mapped.table} · ${formatRp(mapped.total)}) ditemukan!`
          );
        }
      } catch (err: any) {
        showToast("error", err?.message || `Kode "${rawCode}" tidak ditemukan.`);
      }
    },
    [showToast]
  );

  const handleConfirmPayment = async () => {
    if (!selectedOrder) return;
    const total = selectedOrder.total || 0;
    const parsedCash = Number(cashReceived || 0);

    if (payMethod === "cash" && parsedCash < total) {
      showToast("error", `Uang tunai kurang! Total tagihan ${formatRp(total)}.`);
      return;
    }

    setProcessingPay(true);
    try {
      const res = await api.processPayment(
        selectedOrder.dbId || selectedOrder.id,
        payMethod,
        payMethod === "cash" ? parsedCash : total,
        {
          reference_number: payMethod === "debit" ? debitRef.trim() || undefined : undefined,
          mark_order_completed: markOrderCompleted,
        }
      );
      showToast("success", res.message || "Pembayaran berhasil dicatat!");
      await loadData();
      setReceiptOrderId(selectedOrder.id);
    } catch (err: any) {
      showToast("error", err?.message || "Gagal memproses pembayaran.");
    } finally {
      setProcessingPay(false);
    }
  };

  const handleGenerateQrisForSelected = async (forceRefresh = false) => {
    if (!selectedOrder) return;
    setQrisBusy(true);
    try {
      const res = await api.createQrisPayment(selectedOrder.id, forceRefresh);
      showToast("success", res.message || "QRIS berhasil dibuat.");
      await loadData();
    } catch (err: any) {
      showToast("error", err?.message || "Gagal membuat QRIS.");
    } finally {
      setQrisBusy(false);
    }
  };

  const handleCheckQrisStatus = async () => {
    if (!selectedOrder) return;
    setQrisBusy(true);
    try {
      const st = await api.checkPaymentStatus(selectedOrder.id);
      await loadData();
      if (st.payment_status === "paid") {
        showToast("success", `Pembayaran QRIS ${selectedOrder.id} sudah LUNAS!`);
      } else {
        showToast(
          "error",
          `Status Midtrans masih "${st.midtrans_transaction_status || "pending"}". Pelanggan belum menyelesaikan bayar atau silakan validasi manual.`
        );
      }
    } catch (err: any) {
      showToast("error", err?.message || "Gagal memeriksa status Midtrans.");
    } finally {
      setQrisBusy(false);
    }
  };

  const handleSimulateQrisSelected = async () => {
    if (!selectedOrder) return;
    setQrisBusy(true);
    try {
      const res = await api.simulateQrisPayment(selectedOrder.id);
      showToast("success", res.message || "Simulasi QRIS sukses!");
      await loadData();
    } catch (err: any) {
      showToast("error", err?.message || "Gagal simulasi QRIS.");
    } finally {
      setQrisBusy(false);
    }
  };

  const handleCompletePaidOrder = async (order: Order) => {
    try {
      const res = await api.completePaidOrder(order.dbId || order.id);
      showToast("success", res.message || `Pesanan ${order.id} selesai & meja dibebaskan.`);
      await loadData();
    } catch (err: any) {
      showToast("error", err?.message || "Gagal menyelesaikan pesanan.");
    }
  };

  // POS Manual Walk-in Order helpers
  const posFilteredMenus = useMemo(() => {
    const q = posSearch.trim().toLowerCase();
    return menus.filter((m) => {
      if (posCategory !== "Semua" && m.category !== posCategory) return false;
      if (q && !m.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [menus, posCategory, posSearch]);

  const posAddItem = (item: MenuItem) => {
    setPosCart((prev) => {
      const ex = prev.find((c) => c.item.id === item.id);
      if (ex) return prev.map((c) => (c.item.id === item.id ? { ...c, qty: c.qty + 1 } : c));
      return [...prev, { item, qty: 1 }];
    });
  };

  const posUpdateQty = (id: string | number, delta: number) => {
    setPosCart((prev) =>
      prev
        .map((c) => (c.item.id === id ? { ...c, qty: c.qty + delta } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const posSubtotal = posCart.reduce((acc, c) => acc + c.item.price * c.qty, 0);
  const posService = settings.service_charge_enabled
    ? Math.round(posSubtotal * (Number(settings.service_charge_percent || 0) / 100))
    : 0;
  const posTax = settings.tax_enabled
    ? Math.round(posSubtotal * (Number(settings.tax_percent || 0) / 100))
    : 0;
  const posTotal = posSubtotal + posService + posTax;

  const handleSubmitPosOrder = async (payImmediately: boolean) => {
    if (posCart.length === 0) {
      showToast("error", "Pilih minimal 1 item menu terlebih dahulu.");
      return;
    }
    setPosSubmitting(true);
    try {
      const created = await api.createOrder({
        source: "cashier",
        table_number: posOrderType === "dine-in" ? posTableNum : undefined,
        customer_name: posCustomerName.trim() || "Pelanggan Walk-In",
        order_type: posOrderType,
        notes: posNotes.trim() || undefined,
        payment_method: posPayMethod,
        items: posCart.map(({ item, qty }) => ({
          menu_id: item.id,
          name: item.name,
          quantity: qty,
        })),
      });

      const ordNum = created.order?.order_number || String(created.order?.id || "");
      if (posPayMethod === "qris" && ordNum) {
        await api.createQrisPayment(ordNum).catch(() => {});
      }

      await loadData();
      setPosOpen(false);
      setPosCart([]);
      setPosCustomerName("");
      setPosNotes("");
      setSelectedOrderId(ordNum);
      setActiveTab("unpaid");

      if (payImmediately && posPayMethod !== "qris") {
        setPayMethod(posPayMethod);
        showToast(
          "success",
          `Pesanan ${ordNum} masuk ke Dapur! Silakan input nominal & konfirmasi bayar di panel kanan.`
        );
      } else {
        showToast(
          "success",
          `Pesanan manual ${ordNum} berhasil dibuat & dikirim ke antrean Dapur.`
        );
      }
    } catch (err: any) {
      showToast("error", err?.message || "Gagal membuat pesanan manual.");
    } finally {
      setPosSubmitting(false);
    }
  };

  const handleCashierLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    try {
      const res = await api.login(loginEmail, loginPassword);
      setCurrentUser(res.user);
      setLoginOpen(false);
      setLoginPassword("");
      showToast("success", `Masuk sebagai ${res.user?.name || "Kasir"}.`);
    } catch (err: any) {
      setLoginError(err?.message || "Email atau kata sandi salah.");
    } finally {
      setLoggingIn(false);
    }
  };

  const cashNumeric = Number(cashReceived || 0);
  const cashChange = selectedOrder ? cashNumeric - (selectedOrder.total || 0) : 0;

  return (
    <div className="h-full flex flex-col bg-beige overflow-hidden">
      {/* Standalone Top Bar (only on /kasir route) */}
      {standalone && (
        <header className="bg-primary-deep text-white px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center shrink-0">
              <CreditCard size={18} className="text-white" />
            </div>
            <div>
              <p className="text-[10px] text-soft-green font-semibold tracking-widest uppercase">
                {settings.restaurant_name || "Saung Pete Cina"}
              </p>
              <h1 className="text-white font-bold text-base leading-tight">
                Kasir & Sistem Pembayaran (POS)
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                gatewayMode === "simulation"
                  ? "bg-gold/15 text-gold border-gold/30"
                  : "bg-success/15 text-soft-green border-success/30"
              }`}
            >
              {gatewayMode === "simulation"
                ? "QRIS: Mode Simulasi Lokal"
                : "QRIS: Midtrans Sandbox Aktif"}
            </span>

            <Link
              to="/kitchen"
              className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/15 text-white text-xs font-semibold px-3 py-1.5 rounded-xl transition-colors"
            >
              <ChefHat size={13} />
              <span>Dapur</span>
            </Link>
            {currentUser?.role === "admin" && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/15 text-white text-xs font-semibold px-3 py-1.5 rounded-xl transition-colors"
              >
                <LayoutDashboard size={13} />
                <span>Admin</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              className="inline-flex items-center gap-1.5 bg-primary hover:bg-primary/90 text-white text-xs font-semibold px-3 py-1.5 rounded-xl border border-white/15 transition-colors"
            >
              <User size={13} />
              <span>{currentUser?.name || "Kasir Aktif"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                api.logout();
                navigate("/login", { replace: true });
              }}
              title="Keluar (Logout)"
              className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-danger/80 text-white/80 hover:text-white text-xs font-semibold px-3 py-1.5 rounded-xl transition-colors"
            >
              <LogOut size={13} />
              <span>Keluar</span>
            </button>
          </div>
        </header>
      )}

      {/* Main Scrollable Container */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden px-4 sm:px-6 py-4 space-y-4">
        {/* Header & Primary Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            {!standalone && (
              <h1 className="text-xl sm:text-2xl font-bold text-dark font-serif">
                Kasir & Pembayaran
              </h1>
            )}
            <p className="text-xs sm:text-sm text-dark/55">
              Validasi QRIS Midtrans, pindai QR tagihan Tunai/Debit, hitung kembalian, dan cetak
              struk
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-2 bg-gold text-white text-xs font-bold px-4 py-2.5 rounded-xl hover:bg-gold/90 transition-colors shadow-sm"
            >
              <ScanLine size={15} />
              Scan QR Pembayaran
            </button>
            <button
              type="button"
              onClick={() => setPosOpen(true)}
              className="inline-flex items-center gap-2 bg-primary text-white text-xs font-bold px-4 py-2.5 rounded-xl hover:bg-primary-deep transition-colors shadow-sm"
            >
              <Plus size={15} />
              Pesanan Manual (POS)
            </button>
            {!standalone && (
              <Link
                to="/kasir"
                target="_blank"
                className="inline-flex items-center gap-1.5 bg-white border border-beige-dark text-dark/70 hover:text-primary text-xs font-semibold px-3 py-2.5 rounded-xl transition-colors"
              >
                <ExternalLink size={13} />
                Layar Penuh
              </Link>
            )}
            <button
              type="button"
              onClick={loadData}
              title="Segarkan Data"
              className="w-9 h-9 rounded-xl bg-white border border-beige-dark flex items-center justify-center text-dark/60 hover:text-primary transition-colors"
            >
              <RefreshCw size={15} />
            </button>
          </div>
        </div>

        {/* Toast Notification */}
        {toast && (
          <div
            className={`shrink-0 rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 border ${
              toast.type === "success"
                ? "bg-success/10 border-success/30 text-success"
                : "bg-danger/10 border-danger/30 text-danger"
            }`}
          >
            <span className="flex items-center gap-2">
              {toast.type === "success" ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
              {toast.text}
            </span>
            <button type="button" onClick={() => setToast(null)}>
              <X size={14} />
            </button>
          </div>
        )}

        {/* Shift Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 shrink-0">
          <div className="bg-white rounded-2xl border border-beige-dark p-3.5">
            <p className="text-[11px] font-semibold text-dark/45 uppercase">Menunggu Bayar</p>
            <p className="text-lg sm:text-xl font-extrabold text-wood mt-1">
              {summary ? summary.pending_count : unpaidOrders.length} Tagihan
            </p>
            <p className="text-xs text-dark/50 mt-0.5">
              {formatRp(
                summary
                  ? summary.pending_total
                  : unpaidOrders.reduce((acc, o) => acc + o.total, 0)
              )}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-beige-dark p-3.5">
            <p className="text-[11px] font-semibold text-dark/45 uppercase">
              Pemasukan Hari Ini
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-primary mt-1">
              {formatRp(summary?.total_paid_revenue || 0)}
            </p>
            <p className="text-xs text-success font-medium mt-0.5">
              {summary?.paid_count || 0} transaksi lunas
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-beige-dark p-3.5">
            <p className="text-[11px] font-semibold text-dark/45 uppercase flex items-center gap-1">
              <Banknote size={12} className="text-primary" /> Tunai (Cash)
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-dark mt-1">
              {formatRp(summary?.cash_total || 0)}
            </p>
            <p className="text-xs text-dark/50 mt-0.5">{summary?.cash_count || 0} transaksi</p>
          </div>

          <div className="bg-white rounded-2xl border border-beige-dark p-3.5">
            <p className="text-[11px] font-semibold text-dark/45 uppercase flex items-center gap-1">
              <QrCode size={12} className="text-primary" /> QRIS & Debit
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-dark mt-1">
              {formatRp((summary?.qris_total || 0) + (summary?.debit_total || 0))}
            </p>
            <p className="text-xs text-dark/50 mt-0.5">
              QRIS: {summary?.qris_count || 0} · Debit: {summary?.debit_count || 0}
            </p>
          </div>
        </div>

        {/* Main Split Workspace: Left Orders Queue + Right Payment Desk */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden">
          {/* LEFT: Queue & Tabs (7 cols) */}
          <div className="lg:col-span-7 flex flex-col bg-white rounded-2xl border border-beige-dark overflow-hidden min-h-0">
            {/* Tabs + Search */}
            <div className="p-3.5 border-b border-beige-dark space-y-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  {
                    id: "unpaid" as const,
                    label: "Antrean Bayar",
                    count: unpaidOrders.length,
                  },
                  {
                    id: "paid_active" as const,
                    label: "Siap Tutup Meja",
                    count: paidActiveOrders.length,
                  },
                  {
                    id: "history" as const,
                    label: "Riwayat Lunas",
                    count: historyOrders.length,
                  },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 ${
                      activeTab === t.id
                        ? "bg-primary text-white"
                        : "bg-beige text-dark/65 hover:text-dark"
                    }`}
                  >
                    <span>{t.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                        activeTab === t.id ? "bg-white/20 text-white" : "bg-white text-dark/70"
                      }`}
                    >
                      {t.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-dark/35"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nomor pesanan, kode PAY-..., meja, atau nama..."
                    className="w-full rounded-xl border border-beige-dark bg-beige/50 pl-9 pr-3 py-2 text-xs text-dark outline-none focus:border-primary focus:bg-white"
                  />
                </div>
                {activeTab === "unpaid" && (
                  <div className="flex items-center gap-1">
                    {(["all", "Cash", "QRIS", "Debit"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMethodFilter(m)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                          methodFilter === m
                            ? "bg-primary/10 border-primary text-primary"
                            : "border-beige-dark text-dark/55 hover:border-primary/40"
                        }`}
                      >
                        {m === "all" ? "Semua" : m === "Cash" ? "Tunai" : m}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Order List */}
            <div className="flex-1 overflow-y-auto divide-y divide-beige-dark/60">
              {loading ? (
                <div className="p-10 text-center text-sm text-dark/40">
                  Memuat daftar tagihan...
                </div>
              ) : displayedOrders.length === 0 ? (
                <div className="p-10 text-center text-sm text-dark/40 space-y-1">
                  <p className="font-semibold text-dark/55">Tidak ada pesanan di tab ini</p>
                  <p className="text-xs">
                    {activeTab === "unpaid"
                      ? "Semua pesanan saat ini sudah lunas."
                      : "Pesanan yang sesuai akan muncul otomatis di sini."}
                  </p>
                </div>
              ) : (
                displayedOrders.map((order) => {
                  const isSelected = selectedOrder?.id === order.id;
                  const kitchenBadge = KITCHEN_STATUS_BADGE[order.status] || KITCHEN_STATUS_BADGE.new;
                  const isPaid = order.paymentStatus === "paid";

                  return (
                    <div
                      key={order.id}
                      onClick={() => setSelectedOrderId(order.id)}
                      className={`p-3.5 cursor-pointer transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                        isSelected
                          ? "bg-primary/8 border-l-4 border-l-primary"
                          : "hover:bg-beige/40"
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-dark text-sm">{order.id}</span>
                          <span className="text-[11px] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-md">
                            {order.orderType === "takeaway" ? "Bawa Pulang" : `Meja ${order.table}`}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${kitchenBadge.cls}`}
                          >
                            Dapur: {kitchenBadge.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-dark/55">
                          <span>{order.customerName || "Pelanggan"}</span>
                          <span>·</span>
                          <span>{order.time} WIB</span>
                          <span>·</span>
                          <span>{order.items.reduce((a, i) => a + i.qty, 0)} item</span>
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                        <span className="font-extrabold text-dark text-sm">
                          {formatRp(order.total)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold bg-beige text-dark/70 px-2 py-0.5 rounded-md">
                            {order.paymentMethod === "Cash" ? "Tunai" : order.paymentMethod}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isPaid
                                ? "bg-success/15 text-success"
                                : "bg-gold/15 text-wood"
                            }`}
                          >
                            {isPaid ? "Lunas" : "Belum Bayar"}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* RIGHT: Payment Counter Desk (5 cols) */}
          <div className="lg:col-span-5 flex flex-col bg-white rounded-2xl border border-beige-dark overflow-hidden min-h-0">
            {!selectedOrder ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                  <ScanLine size={28} />
                </div>
                <h3 className="font-bold text-dark text-base">Meja Kasir Siap Melayani</h3>
                <p className="text-xs text-dark/55 max-w-xs leading-relaxed">
                  Pilih salah satu tagihan di sebelah kiri, atau klik{" "}
                  <strong>Scan QR Pembayaran</strong> untuk memindai QR tagihan dari HP pelanggan.
                </p>
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="inline-flex items-center gap-2 bg-gold text-white text-xs font-bold px-4 py-2.5 rounded-xl hover:bg-gold/90 transition-colors"
                >
                  <QrCode size={14} />
                  Scan QR Tagihan Pelanggan
                </button>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                {/* Selected Order Header */}
                <div className="flex items-start justify-between gap-2 border-b border-beige-dark pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-bold text-dark text-base">{selectedOrder.id}</h2>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          selectedOrder.paymentStatus === "paid"
                            ? "bg-success/15 text-success"
                            : "bg-gold/15 text-wood"
                        }`}
                      >
                        {selectedOrder.paymentStatus === "paid" ? "LUNAS" : "BELUM BAYAR"}
                      </span>
                    </div>
                    <p className="text-xs text-dark/55 mt-0.5">
                      {selectedOrder.customerName || "Pelanggan"} ·{" "}
                      {selectedOrder.orderType === "takeaway"
                        ? "Bawa Pulang"
                        : `Meja ${selectedOrder.table}`}{" "}
                      · Kode: <strong className="font-mono">{selectedOrder.paymentCode}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReceiptOrderId(selectedOrder.id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-dark/70 hover:text-primary border border-beige-dark px-2.5 py-1.5 rounded-xl"
                  >
                    <Printer size={13} />
                    Struk
                  </button>
                </div>

                {/* Items List */}
                <div className="bg-beige/45 rounded-xl p-3 space-y-2 max-h-40 overflow-y-auto border border-beige-dark/60">
                  {selectedOrder.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between text-xs gap-2">
                      <span className="text-dark/80 font-medium">
                        {it.qty}× {it.name}
                      </span>
                      <span className="font-bold text-dark shrink-0">
                        {formatRp(it.price * it.qty)}
                      </span>
                    </div>
                  ))}
                  <div className="border-t border-beige-dark pt-2 mt-1 flex justify-between items-center">
                    <span className="text-xs font-bold text-dark">Total Tagihan</span>
                    <span className="text-lg font-extrabold text-primary">
                      {formatRp(selectedOrder.total)}
                    </span>
                  </div>
                </div>

                {/* If Already Paid */}
                {selectedOrder.paymentStatus === "paid" ? (
                  <div className="space-y-3">
                    <div className="bg-success/10 border border-success/25 rounded-2xl p-4 space-y-2 text-xs">
                      <div className="flex items-center gap-2 text-success font-bold text-sm">
                        <CheckCircle2 size={17} />
                        <span>Pembayaran Sudah Lunas</span>
                      </div>
                      <div className="flex justify-between text-dark/70">
                        <span>Metode Pembayaran</span>
                        <strong className="text-dark">
                          {selectedOrder.paymentMethod === "Cash"
                            ? "Tunai (Cash)"
                            : selectedOrder.paymentMethod}
                        </strong>
                      </div>
                      <div className="flex justify-between text-dark/70">
                        <span>Nominal Dibayar</span>
                        <strong className="text-dark">
                          {formatRp(selectedOrder.amountPaid || selectedOrder.total)}
                        </strong>
                      </div>
                      <div className="flex justify-between text-dark/70">
                        <span>Kembalian</span>
                        <strong className="text-dark">
                          {formatRp(selectedOrder.changeAmount || 0)}
                        </strong>
                      </div>
                      {selectedOrder.referenceNumber && (
                        <div className="flex justify-between text-dark/70">
                          <span>No. Referensi EDC</span>
                          <strong className="text-dark font-mono">
                            {selectedOrder.referenceNumber}
                          </strong>
                        </div>
                      )}
                    </div>

                    {selectedOrder.status !== "done" && (
                      <button
                        type="button"
                        onClick={() => handleCompletePaidOrder(selectedOrder)}
                        className="w-full inline-flex items-center justify-center gap-2 bg-primary text-white text-sm font-bold py-3 rounded-xl hover:bg-primary-deep transition-colors shadow-sm"
                      >
                        <Unlock size={15} />
                        Selesaikan Pesanan & Bebaskan Meja {selectedOrder.table}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setReceiptOrderId(selectedOrder.id)}
                      className="w-full inline-flex items-center justify-center gap-2 border border-primary text-primary text-sm font-bold py-3 rounded-xl hover:bg-primary/5 transition-colors"
                    >
                      <Printer size={15} />
                      Cetak Struk Pembayaran
                    </button>
                  </div>
                ) : (
                  /* Unpaid Order: Cashier Payment Form */
                  <div className="space-y-4">
                    {/* Payment Method Tabs */}
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: "cash" as const, label: "Tunai", icon: Banknote },
                        { id: "qris" as const, label: "QRIS", icon: QrCode },
                        { id: "debit" as const, label: "Debit EDC", icon: CreditCard },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setPayMethod(m.id)}
                          className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                            payMethod === m.id
                              ? "bg-primary text-white border-primary shadow-sm"
                              : "bg-beige/50 text-dark/65 border-beige-dark hover:border-primary/40"
                          }`}
                        >
                          <m.icon size={14} />
                          <span>{m.label}</span>
                        </button>
                      ))}
                    </div>

                    {/* CASH PAYMENT FORM */}
                    {payMethod === "cash" && (
                      <div className="space-y-3">
                        <div>
                          <label className="text-xs font-bold text-dark/70 block mb-1.5">
                            Uang Tunai Diterima (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={500}
                            value={cashReceived}
                            onChange={(e) => setCashReceived(e.target.value)}
                            className="w-full rounded-xl border border-beige-dark bg-beige/50 px-4 py-3 text-lg font-extrabold text-dark outline-none focus:border-primary focus:bg-white"
                          />
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCashReceived(String(Math.round(selectedOrder.total)))}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-primary/10 text-primary hover:bg-primary/15"
                          >
                            Uang Pas
                          </button>
                          {QUICK_CASH_AMOUNTS.map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setCashReceived(String(amt))}
                              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-beige text-dark/70 hover:bg-beige-dark"
                            >
                              {formatRp(amt)}
                            </button>
                          ))}
                        </div>

                        <div
                          className={`rounded-xl p-3 flex items-center justify-between border ${
                            cashChange >= 0
                              ? "bg-success/10 border-success/25 text-success"
                              : "bg-danger/10 border-danger/25 text-danger"
                          }`}
                        >
                          <span className="text-xs font-bold">
                            {cashChange >= 0 ? "Kembalian" : "Uang Kurang"}
                          </span>
                          <span className="text-base font-extrabold">
                            {formatRp(Math.abs(cashChange))}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* QRIS PAYMENT & VALIDATION FORM */}
                    {payMethod === "qris" && (
                      <div className="space-y-3">
                        <div className="bg-beige/60 rounded-xl p-3.5 text-center border border-beige-dark space-y-2">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-dark">
                              {settings.qris_merchant_name || "SAUNG PETE CINA - QRIS"}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                (selectedOrder.gatewayMode || gatewayMode) === "simulation"
                                  ? "bg-gold/20 text-wood"
                                  : "bg-primary/15 text-primary"
                              }`}
                            >
                              {(selectedOrder.gatewayMode || gatewayMode) === "simulation"
                                ? "Simulasi QRIS"
                                : "Midtrans Sandbox"}
                            </span>
                          </div>

                          {selectedOrder.qrisUrl ? (
                            <img
                              src={selectedOrder.qrisUrl}
                              alt="QRIS Kasir"
                              className="w-40 h-40 mx-auto rounded-xl bg-white p-1.5 border border-beige-dark object-contain"
                            />
                          ) : (
                            <div className="py-5">
                              <button
                                type="button"
                                onClick={() => handleGenerateQrisForSelected(false)}
                                disabled={qrisBusy}
                                className="inline-flex items-center gap-1.5 bg-primary text-white text-xs font-bold px-4 py-2 rounded-xl"
                              >
                                <QrCode size={14} />
                                {qrisBusy ? "Membuat QRIS..." : "Generate QRIS Midtrans"}
                              </button>
                            </div>
                          )}

                          <p className="text-[11px] text-dark/60">
                            Pelanggan dapat scan QRIS dari HP sendiri di meja atau langsung di
                            layar kasir, lalu cek status otomatis / validasi lunas di bawah.
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={handleCheckQrisStatus}
                            disabled={qrisBusy}
                            className="inline-flex items-center justify-center gap-1.5 bg-beige text-dark/80 text-xs font-bold py-2.5 px-3 rounded-xl hover:bg-beige-dark disabled:opacity-50"
                          >
                            <RefreshCw size={13} className={qrisBusy ? "animate-spin" : ""} />
                            Cek Status Midtrans
                          </button>
                          <button
                            type="button"
                            onClick={() => handleGenerateQrisForSelected(true)}
                            disabled={qrisBusy}
                            className="inline-flex items-center justify-center gap-1.5 bg-beige text-dark/80 text-xs font-bold py-2.5 px-3 rounded-xl hover:bg-beige-dark disabled:opacity-50"
                          >
                            <QrCode size={13} />
                            Buat Ulang QRIS
                          </button>
                        </div>

                        {(selectedOrder.gatewayMode === "simulation" ||
                          gatewayMode === "simulation") && (
                          <button
                            type="button"
                            onClick={handleSimulateQrisSelected}
                            disabled={qrisBusy}
                            className="w-full inline-flex items-center justify-center gap-1.5 bg-primary/10 text-primary text-xs font-bold py-2 px-3 rounded-xl hover:bg-primary/15"
                          >
                            <Sparkles size={13} />
                            Simulasi Callback QRIS Sukses (Mode Demo)
                          </button>
                        )}
                      </div>
                    )}

                    {/* DEBIT EDC PAYMENT FORM */}
                    {payMethod === "debit" && (
                      <div className="space-y-2.5">
                        <label className="text-xs font-bold text-dark/70 block">
                          Nomor Referensi / Approval Code EDC (Opsional)
                        </label>
                        <input
                          type="text"
                          value={debitRef}
                          onChange={(e) => setDebitRef(e.target.value)}
                          placeholder="Misal: EDC-884120 / BCA-0021"
                          className="w-full rounded-xl border border-beige-dark bg-beige/50 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white"
                        />
                        <p className="text-[11px] text-dark/50">
                          Pastikan transaksi pada mesin EDC sudah berstatus Approved sebelum
                          konfirmasi.
                        </p>
                      </div>
                    )}

                    {/* Checkbox Selesaikan & Bebaskan Meja */}
                    <label className="flex items-start gap-2.5 bg-beige/50 rounded-xl p-3 border border-beige-dark/60 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={markOrderCompleted}
                        onChange={(e) => setMarkOrderCompleted(e.target.checked)}
                        className="mt-0.5 accent-primary"
                      />
                      <span className="text-xs text-dark/75 leading-snug">
                        <strong>Selesaikan pesanan & bebaskan Meja {selectedOrder.table}</strong>{" "}
                        setelah lunas (hilangkan centang jika pelanggan bayar di muka sementara
                        pesanan masih dimasak di Dapur).
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={handleConfirmPayment}
                      disabled={
                        processingPay || (payMethod === "cash" && cashChange < 0)
                      }
                      className="w-full bg-success text-white font-bold py-3.5 rounded-xl text-sm hover:bg-success/90 transition-colors shadow-md disabled:opacity-45 flex items-center justify-center gap-2"
                    >
                      <CheckCircle2 size={16} />
                      {processingPay
                        ? "Memproses Pelunasan..."
                        : payMethod === "qris"
                        ? "Validasi Lunas QRIS & Cetak Struk"
                        : payMethod === "debit"
                        ? "Konfirmasi Bayar Debit & Cetak Struk"
                        : "Konfirmasi Bayar Tunai & Cetak Struk"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MODAL: PESANAN MANUAL KASIR (POS WALK-IN) */}
      {posOpen && (
        <div className="fixed inset-0 z-50 bg-dark/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-2xl border border-beige-dark shadow-2xl w-full max-w-5xl h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-beige-dark flex items-center justify-between bg-beige/50 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary text-white flex items-center justify-center">
                  <ShoppingCart size={17} />
                </div>
                <div>
                  <h3 className="font-bold text-dark text-sm sm:text-base">
                    Buat Pesanan Manual (POS Kasir)
                  </h3>
                  <p className="text-[11px] text-dark/50">
                    Untuk pelanggan walk-in / pesan langsung di meja kasir tanpa scan QR
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPosOpen(false)}
                className="w-8 h-8 rounded-xl border border-beige-dark bg-white flex items-center justify-center text-dark/55 hover:text-dark"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
              {/* Menu Catalog (7 cols) */}
              <div className="lg:col-span-7 flex flex-col border-b lg:border-b-0 lg:border-r border-beige-dark min-h-0">
                <div className="p-3 border-b border-beige-dark space-y-2 shrink-0">
                  <div className="relative">
                    <Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-dark/35"
                    />
                    <input
                      type="text"
                      value={posSearch}
                      onChange={(e) => setPosSearch(e.target.value)}
                      placeholder="Cari menu makanan atau minuman..."
                      className="w-full rounded-xl border border-beige-dark bg-beige/50 pl-9 pr-3 py-2 text-xs text-dark outline-none focus:border-primary focus:bg-white"
                    />
                  </div>
                  <div className="flex gap-1 overflow-x-auto pb-0.5">
                    {CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setPosCategory(cat)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                          posCategory === cat
                            ? "bg-primary text-white"
                            : "bg-beige text-dark/60 hover:text-primary"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 content-start">
                  {posFilteredMenus.map((item) => {
                    const qty = posCart.find((c) => c.item.id === item.id)?.qty || 0;
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-beige-dark p-2.5 flex items-center gap-2.5 bg-white hover:border-primary/40 transition-colors"
                      >
                        {item.image ? (
                          <img
                            src={item.image}
                            alt={item.name}
                            className="w-12 h-12 rounded-lg object-cover shrink-0 bg-beige"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                            <UtensilsCrossed size={16} className="text-primary/50" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-dark truncate">{item.name}</p>
                          <p className="text-xs font-semibold text-primary mt-0.5">
                            {formatRp(item.price)}
                          </p>
                        </div>
                        {qty > 0 ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => posUpdateQty(item.id, -1)}
                              className="w-6 h-6 rounded-md border border-beige-dark flex items-center justify-center text-dark/70"
                            >
                              <Minus size={11} />
                            </button>
                            <span className="text-xs font-bold w-4 text-center">{qty}</span>
                            <button
                              type="button"
                              onClick={() => posAddItem(item)}
                              className="w-6 h-6 rounded-md bg-primary text-white flex items-center justify-center"
                            >
                              <Plus size={11} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => posAddItem(item)}
                            className="w-7 h-7 rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-white flex items-center justify-center shrink-0 transition-colors"
                          >
                            <Plus size={14} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Order Summary & Customer Form (5 cols) */}
              <div className="lg:col-span-5 flex flex-col min-h-0 bg-beige/30">
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-bold text-dark/65 block mb-1">
                        Nama Pelanggan
                      </label>
                      <input
                        type="text"
                        value={posCustomerName}
                        onChange={(e) => setPosCustomerName(e.target.value)}
                        placeholder="Pelanggan Walk-In"
                        className="w-full rounded-xl border border-beige-dark bg-white px-3 py-2 text-xs text-dark outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-dark/65 block mb-1">
                        Tipe Pesanan
                      </label>
                      <select
                        value={posOrderType}
                        onChange={(e) =>
                          setPosOrderType(e.target.value as "dine-in" | "takeaway")
                        }
                        className="w-full rounded-xl border border-beige-dark bg-white px-3 py-2 text-xs text-dark outline-none focus:border-primary"
                      >
                        <option value="dine-in">Makan di Tempat</option>
                        <option value="takeaway">Bawa Pulang</option>
                      </select>
                    </div>
                  </div>

                  {posOrderType === "dine-in" && (
                    <div>
                      <label className="text-[11px] font-bold text-dark/65 block mb-1">
                        Nomor Meja
                      </label>
                      <select
                        value={posTableNum}
                        onChange={(e) => setPosTableNum(Number(e.target.value))}
                        className="w-full rounded-xl border border-beige-dark bg-white px-3 py-2 text-xs text-dark outline-none focus:border-primary"
                      >
                        {(tables.length > 0
                          ? tables.map((t) => t.table_number)
                          : Array.from({ length: settings.total_tables || 12 }, (_, i) => i + 1)
                        ).map((num) => (
                          <option key={num} value={num}>
                            Meja {num}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="text-[11px] font-bold text-dark/65 block mb-1">
                      Metode Pembayaran Awal
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(["cash", "qris", "debit"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPosPayMethod(m)}
                          className={`py-2 rounded-xl text-xs font-bold border ${
                            posPayMethod === m
                              ? "bg-primary text-white border-primary"
                              : "bg-white text-dark/65 border-beige-dark"
                          }`}
                        >
                          {m === "cash" ? "Tunai" : m === "qris" ? "QRIS" : "Debit"}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-dark/65 block mb-1">
                      Catatan Dapur (Opsional)
                    </label>
                    <input
                      type="text"
                      value={posNotes}
                      onChange={(e) => setPosNotes(e.target.value)}
                      placeholder="Misal: sambal dipisah..."
                      className="w-full rounded-xl border border-beige-dark bg-white px-3 py-2 text-xs text-dark outline-none focus:border-primary"
                    />
                  </div>

                  {/* Cart Items */}
                  <div className="bg-white rounded-xl border border-beige-dark p-3 space-y-2">
                    <p className="text-[11px] font-bold text-dark/55 uppercase">
                      Keranjang ({posCart.reduce((a, c) => a + c.qty, 0)} item)
                    </p>
                    {posCart.length === 0 ? (
                      <p className="text-xs text-dark/40 py-4 text-center">
                        Belum ada menu dipilih
                      </p>
                    ) : (
                      posCart.map(({ item, qty }) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between text-xs gap-2"
                        >
                          <span className="text-dark/80 truncate">
                            {qty}× {item.name}
                          </span>
                          <span className="font-bold text-dark shrink-0">
                            {formatRp(item.price * qty)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="p-4 bg-white border-t border-beige-dark space-y-2.5 shrink-0">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-bold text-dark/65">Total Tagihan</span>
                    <span className="text-lg font-extrabold text-primary">
                      {formatRp(posTotal)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSubmitPosOrder(true)}
                    disabled={posSubmitting || posCart.length === 0}
                    className="w-full bg-primary text-white font-bold py-3 rounded-xl text-xs hover:bg-primary-deep transition-colors disabled:opacity-45"
                  >
                    {posSubmitting ? "Membuat Pesanan..." : "Buat Pesanan & Lanjut Bayar"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: OPSIONAL LOGIN / GANTI AKUN KASIR */}
      {loginOpen && (
        <div className="fixed inset-0 z-50 bg-dark/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-beige-dark shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-beige-dark flex items-center justify-between bg-beige/50">
              <h3 className="font-bold text-dark text-sm flex items-center gap-2">
                <LogIn size={15} className="text-primary" />
                Akun Kasir Aktif
              </h3>
              <button
                type="button"
                onClick={() => setLoginOpen(false)}
                className="w-7 h-7 rounded-lg border border-beige-dark bg-white flex items-center justify-center text-dark/55"
              >
                <X size={14} />
              </button>
            </div>
            <form onSubmit={handleCashierLogin} className="p-5 space-y-3">
              {currentUser && (
                <div className="bg-primary/5 border border-primary/20 rounded-xl p-3 flex items-center justify-between">
                  <div className="text-xs">
                    <p className="font-bold text-dark">{currentUser.name}</p>
                    <p className="text-dark/50">
                      {currentUser.email} ({currentUser.role})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      api.logout();
                      setCurrentUser(null);
                      setLoginOpen(false);
                      navigate("/login", { replace: true });
                    }}
                    className="text-xs text-danger font-bold inline-flex items-center gap-1"
                  >
                    <LogOut size={12} /> Keluar
                  </button>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-dark/65 block mb-1">
                  Email Kasir / Admin
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full rounded-xl border border-beige-dark bg-beige/50 px-3 py-2 text-sm text-dark outline-none focus:border-primary focus:bg-white"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-dark/65 block mb-1">Kata Sandi</label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full rounded-xl border border-beige-dark bg-beige/50 px-3 py-2 text-sm text-dark outline-none focus:border-primary focus:bg-white"
                />
              </div>
              {loginError && <p className="text-xs text-danger font-medium">{loginError}</p>}
              <button
                type="submit"
                disabled={loggingIn}
                className="w-full bg-primary text-white text-xs font-bold py-2.5 rounded-xl hover:bg-primary-deep disabled:opacity-50"
              >
                {loggingIn ? "Memeriksa..." : "Masuk / Ganti Akun Kasir"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* QR SCANNER & THERMAL RECEIPT MODALS */}
      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleQrScanned}
      />
      <ReceiptModal
        orderId={receiptOrderId}
        onClose={() => setReceiptOrderId(null)}
      />
    </div>
  );
}

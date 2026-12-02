import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useParams } from "react-router-dom";
import {
  ShoppingCart,
  Plus,
  Minus,
  X,
  ChevronRight,
  CheckCircle2,
  Clock,
  ChefHat,
  Bell,
  Package,
  UtensilsCrossed,
  ShieldAlert,
  RefreshCw,
  Timer,
  QrCode,
  Banknote,
  CreditCard,
  Receipt,
  ExternalLink,
  Copy,
  Check,
  Sparkles,
} from "lucide-react";
import {
  CATEGORIES,
  formatRp,
  api,
  getCachedSettings,
  mapDbMenuToUi,
  mapDbOrderToUi,
  type MenuCategory,
  type MenuItem,
  type Order,
  type RestaurantSettings,
} from "../lib/api";
import ReceiptModal from "../components/ReceiptModal";

interface CartItem {
  item: MenuItem;
  qty: number;
}

const STATUS_STEPS = [
  { key: "received", label: "Diterima", icon: CheckCircle2 },
  { key: "processing", label: "Diproses", icon: Clock },
  { key: "preparing", label: "Disiapkan", icon: ChefHat },
  { key: "ready", label: "Siap", icon: Bell },
  { key: "done", label: "Selesai", icon: Package },
];

const DB_STATUS_TO_STEP: Record<string, number> = {
  new: 1,
  processing: 2,
  preparing: 3,
  ready: 4,
  completed: 5,
  done: 5,
};

function getSessionStorageKey(qrToken: string | null, tableNum: number) {
  return qrToken ? `spc_session_qr_${qrToken}` : `spc_session_table_${tableNum}`;
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function CustomerOrder() {
  const routeParams = useParams<{ qrToken?: string }>();
  const urlParams = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      qrToken: routeParams.qrToken || params.get("qr"),
      tableParam: Number(params.get("table")) || 5,
    };
  }, [routeParams.qrToken]);

  const [settings, setSettings] = useState<RestaurantSettings>(() => getCachedSettings());
  const [tableNumber, setTableNumber] = useState<number>(urlParams.tableParam);
  const [qrToken, setQrToken] = useState<string | null>(urlParams.qrToken);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<string | null>(null);
  const [sessionDurationMinutes, setSessionDurationMinutes] = useState<number>(
    () => getCachedSettings().session_duration_minutes || 15
  );
  const [remainingSeconds, setRemainingSeconds] = useState<number>(15 * 60);
  const [lockedByOther, setLockedByOther] = useState<boolean>(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [initializingSession, setInitializingSession] = useState<boolean>(true);

  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [loadingMenus, setLoadingMenus] = useState(true);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<MenuCategory>("Semua");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState("Pelanggan");
  const [orderType, setOrderType] = useState<"dine-in" | "takeaway">("dine-in");
  const [orderNote, setOrderNote] = useState("");
  const [selectedPayMethod, setSelectedPayMethod] = useState<"cash" | "qris" | "debit">("cash");
  const [step, setStep] = useState<"menu" | "cart" | "confirm" | "tracking">("menu");
  const [orderStatus, setOrderStatus] = useState(1);
  const [orderNumber, setOrderNumber] = useState("");
  const [trackedOrder, setTrackedOrder] = useState<Order | null>(null);
  const [qrisLoading, setQrisLoading] = useState(false);
  const [checkingPay, setCheckingPay] = useState(false);
  const [simulatingPay, setSimulatingPay] = useState(false);
  const [payNotice, setPayNotice] = useState<string | null>(null);
  const [copiedQris, setCopiedQris] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);
  const [activeTableOrder, setActiveTableOrder] = useState<{
    order_number: string;
    status: string;
    customer_name?: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const tableNumberRef = useRef(tableNumber);
  tableNumberRef.current = tableNumber;

  const initOrRenewSession = useCallback(
    async (renew = false) => {
      setInitializingSession(true);
      setSessionError(null);
      try {
        const storageKey = getSessionStorageKey(urlParams.qrToken, urlParams.tableParam);
        const savedToken =
          localStorage.getItem(storageKey) ||
          localStorage.getItem(`spc_session_table_${tableNumberRef.current}`);

        const res = await api.initTableSession({
          qr_token: urlParams.qrToken,
          table_number: urlParams.qrToken ? undefined : urlParams.tableParam,
          client_session_token: savedToken,
          renew,
        });

        const resolvedTableNum = res.table?.table_number || urlParams.tableParam;
        const resolvedQr = res.table?.qr_token || urlParams.qrToken;
        setTableNumber(resolvedTableNum);
        setQrToken(resolvedQr);
        setLockedByOther(Boolean(res.locked_by_other));
        setSessionExpiresAt(res.session_expires_at || null);
        if (res.max_duration_minutes) {
          setSessionDurationMinutes(res.max_duration_minutes);
        }

        // Jadikan token sebagai URL halaman secara otomatis (misal: /order/spc-m5-xxxx)
        if (resolvedQr && typeof window !== "undefined") {
          const targetPath = `/order/${encodeURIComponent(resolvedQr)}`;
          if (window.location.pathname !== targetPath || window.location.search) {
            window.history.replaceState(null, "", targetPath);
          }
        }

        if (res.session_token) {
          setSessionToken(res.session_token);
          localStorage.setItem(getSessionStorageKey(resolvedQr, resolvedTableNum), res.session_token);
          localStorage.setItem(`spc_session_table_${resolvedTableNum}`, res.session_token);
        }

        if (res.table?.active_orders && res.table.active_orders.length > 0) {
          const latest = res.table.active_orders[0];
          setActiveTableOrder({
            order_number: latest.order_number || latest.id,
            status: latest.status || "new",
            customer_name: latest.customer_name,
          });
        } else {
          setActiveTableOrder(null);
        }
      } catch (err: any) {
        setSessionError(err?.message || "Gagal memvalidasi QR Code meja.");
      } finally {
        setInitializingSession(false);
      }
    },
    [urlParams.qrToken, urlParams.tableParam]
  );

  useEffect(() => {
    let active = true;
    setLoadingMenus(true);
    api
      .getSettings()
      .then((res) => {
        if (active && res.settings) {
          setSettings(res.settings);
          setSessionDurationMinutes(res.settings.session_duration_minutes || 15);
          if (!res.settings.allow_takeaway_qr) {
            setOrderType("dine-in");
          }
        }
      })
      .catch(() => {});

    api
      .getMenus()
      .then((res) => {
        if (active && Array.isArray(res.menus)) {
          setMenus(res.menus.map(mapDbMenuToUi));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingMenus(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    initOrRenewSession(false);
  }, [initOrRenewSession]);

  // Countdown timer untuk batas waktu maksimal pemesanan di meja (15 menit)
  useEffect(() => {
    if (!sessionExpiresAt) return;
    const updateTimer = () => {
      const diffMs = new Date(sessionExpiresAt).getTime() - Date.now();
      setRemainingSeconds(Math.max(0, Math.floor(diffMs / 1000)));
    };
    updateTimer();
    const iv = setInterval(updateTimer, 1000);
    return () => clearInterval(iv);
  }, [sessionExpiresAt]);

  const isSessionExpired =
    !initializingSession && !lockedByOther && Boolean(sessionExpiresAt) && remainingSeconds <= 0 && step !== "tracking";

  const refreshTrackedOrder = useCallback(async (ordNum: string, checkGateway = false) => {
    try {
      if (checkGateway) {
        await api.checkPaymentStatus(ordNum).catch(() => {});
      }
      const res = await api.getOrderDetail(ordNum);
      if (res.order) {
        const mapped = mapDbOrderToUi(res.order);
        setTrackedOrder(mapped);
        const st = res.order.status;
        setOrderStatus(DB_STATUS_TO_STEP[st] ?? 1);
        setActiveTableOrder(
          st === "completed" || st === "done"
            ? null
            : { order_number: ordNum, status: st, customer_name: mapped.customerName }
        );
      }
    } catch {
      // ignore polling error
    }
  }, []);

  useEffect(() => {
    if (step !== "tracking" || !orderNumber) return;
    const checkStatus = () => {
      const shouldCheckGateway =
        trackedOrder?.paymentMethod === "QRIS" && trackedOrder?.paymentStatus !== "paid";
      refreshTrackedOrder(orderNumber, shouldCheckGateway);
    };

    checkStatus();
    const iv = setInterval(checkStatus, 3000);
    window.addEventListener("storage", checkStatus);
    return () => {
      clearInterval(iv);
      window.removeEventListener("storage", checkStatus);
    };
  }, [step, orderNumber, trackedOrder?.paymentMethod, trackedOrder?.paymentStatus, refreshTrackedOrder]);

  const filteredMenu = useMemo(
    () =>
      activeCategory === "Semua"
        ? menus
        : menus.filter((m) => m.category === activeCategory),
    [activeCategory, menus]
  );

  const cartCount = cart.reduce((acc, c) => acc + c.qty, 0);
  const cartSubtotal = cart.reduce((acc, c) => acc + c.item.price * c.qty, 0);
  const cartServiceAmount = settings.service_charge_enabled
    ? Math.round(cartSubtotal * (Number(settings.service_charge_percent || 0) / 100))
    : 0;
  const cartTaxAmount = settings.tax_enabled
    ? Math.round(cartSubtotal * (Number(settings.tax_percent || 0) / 100))
    : 0;
  const cartTotal = cartSubtotal + cartServiceAmount + cartTaxAmount;

  const activePaymentNames = [
    settings.enable_cash ? "Cash" : null,
    settings.enable_debit ? "Debit" : null,
    settings.enable_qris ? "QRIS" : null,
  ].filter(Boolean) as string[];

  const addToCart = (item: MenuItem) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.item.id === item.id);
      if (existing) {
        return prev.map((c) => (c.item.id === item.id ? { ...c, qty: c.qty + 1 } : c));
      }
      return [...prev, { item, qty: 1 }];
    });
  };

  const updateQty = (id: string | number, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.item.id === id ? { ...c, qty: c.qty + delta } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const getQty = (id: string | number) => cart.find((c) => c.item.id === id)?.qty ?? 0;

  const handleOrder = async () => {
    if (lockedByOther) {
      setOrderError("Meja ini sedang digunakan oleh pelanggan lain. Anda tidak dapat membuat pesanan baru.");
      return;
    }
    if (isSessionExpired) {
      setOrderError(
        `Waktu sesi pemesanan (${sessionDurationMinutes} menit) telah habis. Silakan mulai sesi baru.`
      );
      return;
    }
    setSubmitting(true);
    setOrderError(null);
    setPayNotice(null);
    try {
      const res = await api.createOrder({
        table_number: tableNumber,
        qr_token: qrToken,
        session_token: sessionToken,
        customer_name: customerName.trim() || "Pelanggan",
        order_type: orderType,
        notes: orderNote.trim() || undefined,
        payment_method: selectedPayMethod,
        items: cart.map(({ item, qty }) => ({
          menu_id: item.id,
          name: item.name,
          quantity: qty,
        })),
      });
      const ordNum = res.order?.order_number || String(res.order?.id || "");
      setOrderNumber(ordNum);
      setTrackedOrder(mapDbOrderToUi(res.order));
      setActiveTableOrder({ order_number: ordNum, status: "new", customer_name: customerName });
      setOrderStatus(1);
      setStep("tracking");

      if (selectedPayMethod === "qris" && ordNum) {
        setQrisLoading(true);
        try {
          await api.createQrisPayment(ordNum);
          await refreshTrackedOrder(ordNum, false);
        } catch (qErr: any) {
          setPayNotice(qErr?.message || "Gagal membuat QR QRIS. Silakan coba muat ulang QRIS.");
        } finally {
          setQrisLoading(false);
        }
      }
    } catch (err: any) {
      setOrderError(err?.message || "Gagal mengirim pesanan ke server. Pastikan server backend aktif.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerateQris = async (forceRefresh = false) => {
    if (!orderNumber) return;
    setQrisLoading(true);
    setPayNotice(null);
    try {
      const res = await api.createQrisPayment(orderNumber, forceRefresh);
      if (res.fallback_reason) {
        setPayNotice("Mode Simulasi QRIS aktif (Midtrans Sandbox belum/tidak merespons).");
      }
      await refreshTrackedOrder(orderNumber, false);
    } catch (err: any) {
      setPayNotice(err?.message || "Gagal memuat QRIS.");
    } finally {
      setQrisLoading(false);
    }
  };

  const handleManualCheckPayment = async () => {
    if (!orderNumber) return;
    setCheckingPay(true);
    setPayNotice(null);
    try {
      const st = await api.checkPaymentStatus(orderNumber);
      await refreshTrackedOrder(orderNumber, false);
      if (st.payment_status === "paid") {
        setPayNotice("Pembayaran telah terkonfirmasi Lunas!");
      } else {
        setPayNotice("Status masih menunggu pembayaran. Selesaikan di aplikasi e-wallet atau validasi di kasir.");
      }
    } catch (err: any) {
      setPayNotice(err?.message || "Gagal memeriksa status pembayaran.");
    } finally {
      setCheckingPay(false);
    }
  };

  const handleSimulateQris = async () => {
    if (!orderNumber) return;
    setSimulatingPay(true);
    setPayNotice(null);
    try {
      await api.simulateQrisPayment(orderNumber);
      await refreshTrackedOrder(orderNumber, false);
      setPayNotice("Simulasi pembayaran QRIS sukses! Status pesanan kini Lunas.");
    } catch (err: any) {
      setPayNotice(err?.message || "Gagal mensimulasikan pembayaran QRIS.");
    } finally {
      setSimulatingPay(false);
    }
  };

  return (
    <div className="h-full bg-primary-deep flex items-center justify-center overflow-hidden">
      <div className="w-[390px] h-full bg-beige flex flex-col relative overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="bg-primary text-white px-4 pt-8 pb-3.5 shrink-0">
          <div className="flex items-center justify-between mb-1">
            <div>
              <p className="text-xs text-soft-green font-medium tracking-widest uppercase">
                {settings.restaurant_name || "Saung Pete Cina"}
              </p>
              <h1 className="text-lg font-bold leading-tight mt-0.5">Selamat Datang!</h1>
            </div>
            <div className="bg-white/10 rounded-xl px-3 py-2 text-center border border-white/20">
              <p className="text-[10px] text-soft-green font-medium">MEJA</p>
              <p className="text-xl font-bold leading-none">{tableNumber}</p>
            </div>
          </div>
          <p className="text-xs text-white/60 mt-0.5">
            {settings.welcome_message || "Silakan pilih menu dan pesan langsung dari meja Anda"}
          </p>

          {/* Timer Sesi Pemesanan Meja (15 Menit) */}
          {!lockedByOther && sessionExpiresAt && step !== "tracking" && (
            <div
              className={`mt-2.5 rounded-xl px-3 py-1.5 flex items-center justify-between text-xs font-medium border ${
                remainingSeconds <= 180
                  ? "bg-danger/25 border-danger/50 text-white"
                  : "bg-white/10 border-white/15 text-white/90"
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Timer size={13} className="text-soft-green shrink-0" />
                <span>Batas Waktu Pemesanan:</span>
              </span>
              <span className="font-mono font-bold text-sm tracking-wider">
                {formatCountdown(remainingSeconds)}
              </span>
            </div>
          )}

          {step === "menu" && activeTableOrder && (
            <button
              onClick={() => {
                setOrderNumber(activeTableOrder.order_number);
                setOrderStatus(DB_STATUS_TO_STEP[activeTableOrder.status] ?? 1);
                setStep("tracking");
              }}
              className="mt-2 w-full bg-gold text-white rounded-xl px-3 py-2 flex items-center justify-between text-xs font-semibold shadow-sm hover:bg-gold/90 transition-colors"
            >
              <span className="flex items-center gap-1.5">
                <Clock size={13} />
                Pesanan Aktif Meja {tableNumber}: <strong>{activeTableOrder.order_number}</strong>
              </span>
              <span className="underline">Pantau &rarr;</span>
            </button>
          )}
        </div>

        {/* Layar Proteksi: Jika Pemesanan QR Ditutup Sementara oleh Admin */}
        {!settings.is_ordering_open && step !== "tracking" ? (
          <div className="flex-1 overflow-y-auto px-5 py-8 flex flex-col items-center justify-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-danger/10 border border-danger/20 flex items-center justify-center mb-4">
              <Clock size={32} className="text-danger" />
            </div>
            <h2 className="text-lg font-bold text-dark">Pemesanan QR Sedang Ditutup</h2>
            <p className="text-xs text-dark/60 mt-2 leading-relaxed">
              Mohon maaf, pemesanan mandiri melalui QR Code untuk{" "}
              <strong>{settings.restaurant_name}</strong> sedang ditutup sementara. Silakan hubungi
              pelayan atau kasir kami.
            </p>
            <div className="w-full bg-white rounded-2xl border border-beige-dark p-4 mt-5 text-xs text-dark/70 space-y-1">
              <p>
                <strong>Jam Operasional:</strong> {settings.opening_hours}
              </p>
              <p>
                <strong>Kontak Kasir:</strong> {settings.phone}
              </p>
            </div>
            <button
              onClick={() => {
                api.getSettings().then((r) => {
                  if (r.settings) setSettings(r.settings);
                });
              }}
              className="mt-5 inline-flex items-center gap-2 text-xs font-semibold text-primary border border-primary/30 bg-white px-4 py-2.5 rounded-xl hover:bg-primary/5 transition-colors"
            >
              <RefreshCw size={13} />
              Cek Ulang Status Restoran
            </button>
          </div>
        ) : lockedByOther && step !== "tracking" ? (
          <div className="flex-1 overflow-y-auto px-5 py-8 flex flex-col items-center justify-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-gold/15 border border-gold/30 flex items-center justify-center mb-4">
              <ShieldAlert size={32} className="text-wood" />
            </div>
            <h2 className="text-lg font-bold text-dark">
              Meja {tableNumber} Sedang Digunakan
            </h2>
            <p className="text-xs text-dark/60 mt-2 leading-relaxed">
              Sesi pemesanan di <strong>Meja {tableNumber}</strong> sedang terkunci pada perangkat
              pemesan pertama untuk mencegah tabrakan pesanan antar meja maupun pelanggan.
            </p>

            {activeTableOrder ? (
              <div className="w-full bg-white rounded-2xl border border-beige-dark p-4 mt-5 text-left space-y-2.5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-dark/40">
                    Pesanan Aktif di Meja {tableNumber}
                  </span>
                  <span className="text-xs font-bold text-primary bg-primary/10 px-2.5 py-0.5 rounded-full">
                    {activeTableOrder.order_number}
                  </span>
                </div>
                {activeTableOrder.customer_name && (
                  <p className="text-xs text-dark/70">
                    Pemesan: <strong>{activeTableOrder.customer_name}</strong>
                  </p>
                )}
                <button
                  onClick={() => {
                    setOrderNumber(activeTableOrder.order_number);
                    setOrderStatus(DB_STATUS_TO_STEP[activeTableOrder.status] ?? 1);
                    setStep("tracking");
                  }}
                  className="w-full bg-primary text-white font-semibold py-2.5 rounded-xl text-xs hover:bg-primary-deep transition-colors mt-1"
                >
                  Lihat Status Pesanan ({activeTableOrder.order_number})
                </button>
              </div>
            ) : (
              <div className="w-full bg-white rounded-2xl border border-beige-dark p-4 mt-5 text-xs text-dark/60">
                Pelanggan di meja ini sedang dalam batas waktu {sessionDurationMinutes} menit memilih
                menu. Jika pelanggan sebelumnya batal memesan, sesi akan terbuka otomatis setelah
                waktu habis atau di-reset oleh Kasir.
              </div>
            )}

            <button
              onClick={() => initOrRenewSession(false)}
              className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-primary border border-primary/30 bg-white px-4 py-2.5 rounded-xl hover:bg-primary/5 transition-colors"
            >
              <RefreshCw size={13} />
              Cek Ulang Status Meja
            </button>
          </div>
        ) : isSessionExpired ? (
          /* Layar Sesi Habis (Belum Checkout) */
          <div className="flex-1 overflow-y-auto px-5 py-8 flex flex-col items-center justify-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-danger/10 border border-danger/20 flex items-center justify-center mb-4">
              <Timer size={32} className="text-danger" />
            </div>
            <h2 className="text-lg font-bold text-dark">Waktu Sesi Pemesanan Habis</h2>
            <p className="text-xs text-dark/60 mt-2 leading-relaxed">
              Batas waktu maksimal <strong>{sessionDurationMinutes} menit</strong> untuk memilih menu
              di <strong>Meja {tableNumber}</strong> telah berakhir agar meja tidak terkunci secara
              permanen.
            </p>
            {sessionError && (
              <p className="text-xs text-danger mt-2 font-medium">{sessionError}</p>
            )}
            <button
              onClick={() => initOrRenewSession(true)}
              className="mt-6 w-full bg-primary text-white font-bold py-3.5 rounded-2xl text-sm shadow-lg shadow-primary/25 hover:bg-primary-deep transition-colors flex items-center justify-center gap-2"
            >
              <RefreshCw size={15} />
              Mulai Sesi Baru ({sessionDurationMinutes} Menit)
            </button>
          </div>
        ) : (
          <>
            {step === "menu" && (
          <>
            {/* Category Tabs */}
            <div className="bg-white border-b border-beige-dark px-2 py-2 flex gap-1 overflow-x-auto shrink-0">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                    activeCategory === cat
                      ? "bg-primary text-white shadow-sm"
                      : "text-dark/60 hover:text-primary hover:bg-primary/5"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Menu List */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
              {loadingMenus && (
                <div className="text-center py-12 text-dark/40 text-sm">
                  Memuat daftar menu...
                </div>
              )}
              {!loadingMenus && filteredMenu.length === 0 && (
                <div className="text-center py-12 text-dark/40 text-sm">
                  Tidak ada menu tersedia pada kategori ini.
                </div>
              )}
              {filteredMenu.map((item) => (
                <div
                  key={item.id}
                  className={`bg-white rounded-2xl overflow-hidden shadow-sm border border-beige-dark transition-all ${
                    !item.available ? "opacity-60" : ""
                  }`}
                >
                  <div className="relative">
                    {item.image ? (
                      <img
                        src={item.image}
                        alt={item.name}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-36 object-cover bg-beige-dark"
                      />
                    ) : (
                      <div className="w-full h-24 bg-gradient-to-br from-primary/15 via-beige to-wood/15 flex items-center justify-center">
                        <UtensilsCrossed size={28} className="text-primary/35" />
                      </div>
                    )}
                    {!item.available && (
                      <div className="absolute inset-0 bg-dark/50 flex items-center justify-center">
                        <span className="bg-danger text-white text-xs font-bold px-3 py-1 rounded-full">
                          Habis
                        </span>
                      </div>
                    )}
                    <div className="absolute top-2 right-2 bg-primary text-white text-xs font-bold px-2 py-1 rounded-lg">
                      {formatRp(item.price)}
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold text-dark text-sm leading-tight">{item.name}</h3>
                        <p className="text-xs text-dark/50 mt-0.5 leading-relaxed line-clamp-2">
                          {item.description}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      {getQty(item.id) > 0 ? (
                        <div className="flex items-center gap-3 bg-primary/5 rounded-xl px-1 py-1">
                          <button
                            onClick={() => updateQty(item.id, -1)}
                            className="w-7 h-7 rounded-lg bg-white border border-beige-dark flex items-center justify-center text-primary shadow-sm"
                          >
                            <Minus size={13} strokeWidth={2.5} />
                          </button>
                          <span className="text-sm font-bold text-primary w-4 text-center">
                            {getQty(item.id)}
                          </span>
                          <button
                            onClick={() => item.available && addToCart(item)}
                            className="w-7 h-7 rounded-lg bg-primary flex items-center justify-center text-white shadow-sm"
                          >
                            <Plus size={13} strokeWidth={2.5} />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => item.available && addToCart(item)}
                          disabled={!item.available}
                          className="flex items-center gap-1.5 bg-primary text-white text-xs font-semibold px-4 py-2 rounded-xl hover:bg-primary-deep transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Plus size={13} strokeWidth={2.5} />
                          Tambah
                        </button>
                      )}
                      <span className="text-[10px] text-dark/40 bg-beige rounded-lg px-2 py-1 font-medium">
                        {item.category}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
              <div className="h-20" />
            </div>

            {/* Floating Cart Button */}
            {cartCount > 0 && (
              <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-beige via-beige/95 to-transparent pointer-events-none">
                <button
                  onClick={() => setStep("cart")}
                  className="w-full bg-primary text-white rounded-2xl py-4 flex items-center justify-between px-5 shadow-lg shadow-primary/30 pointer-events-auto"
                >
                  <div className="flex items-center gap-3">
                    <div className="bg-white/20 rounded-xl p-1.5">
                      <ShoppingCart size={18} />
                    </div>
                    <span className="font-bold text-sm">{cartCount} item ditambahkan</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">{formatRp(cartTotal)}</span>
                    <ChevronRight size={16} />
                  </div>
                </button>
              </div>
            )}
          </>
        )}

        {step === "cart" && (
          <div className="flex-1 overflow-y-auto flex flex-col">
            <div className="flex items-center gap-3 px-4 py-3 bg-white border-b border-beige-dark shrink-0">
              <button
                onClick={() => setStep("menu")}
                className="w-8 h-8 rounded-xl border border-beige-dark flex items-center justify-center"
              >
                <X size={16} className="text-dark/60" />
              </button>
              <h2 className="font-bold text-dark">Pesanan Saya</h2>
              <span className="ml-auto text-xs bg-primary/10 text-primary font-semibold px-2 py-1 rounded-full">
                {cartCount} item
              </span>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
              {cart.map(({ item, qty }) => (
                <div
                  key={item.id}
                  className="bg-white rounded-2xl p-3 border border-beige-dark flex items-center gap-3"
                >
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.name}
                      className="w-14 h-14 rounded-xl object-cover bg-beige-dark shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                      <UtensilsCrossed size={20} className="text-primary/50" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-dark text-sm leading-tight">{item.name}</p>
                    <p className="text-xs text-primary font-semibold mt-0.5">
                      {formatRp(item.price)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => updateQty(item.id, -1)}
                      className="w-7 h-7 rounded-lg border border-beige-dark flex items-center justify-center text-dark/60"
                    >
                      <Minus size={12} strokeWidth={2.5} />
                    </button>
                    <span className="text-sm font-bold text-dark w-4 text-center">{qty}</span>
                    <button
                      onClick={() => updateQty(item.id, 1)}
                      className="w-7 h-7 rounded-lg bg-primary flex items-center justify-center text-white"
                    >
                      <Plus size={12} strokeWidth={2.5} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white border-t border-beige-dark px-4 py-4 shrink-0 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-semibold text-dark/60 mb-1 block">
                    Nama Pemesan
                  </label>
                  <input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Pelanggan"
                    className="w-full rounded-xl border border-beige-dark bg-beige text-xs text-dark px-3 py-2 outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-dark/60 mb-1 block">
                    Tipe Pesanan
                  </label>
                  <select
                    value={orderType}
                    onChange={(e) => setOrderType(e.target.value as "dine-in" | "takeaway")}
                    className="w-full rounded-xl border border-beige-dark bg-beige text-xs text-dark px-3 py-2 outline-none focus:border-primary"
                  >
                    <option value="dine-in">Makan di Tempat</option>
                    {settings.allow_takeaway_qr && (
                      <option value="takeaway">Bawa Pulang</option>
                    )}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-dark/60 mb-1.5 block">
                  Catatan untuk Dapur (opsional)
                </label>
                <textarea
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder="Misal: tidak pedas, kurangi garam..."
                  className="w-full rounded-xl border border-beige-dark bg-beige text-sm text-dark px-3 py-2.5 resize-none outline-none focus:border-primary transition-colors"
                  rows={2}
                />
              </div>
              {(settings.tax_enabled || settings.service_charge_enabled) && (
                <div className="space-y-1 text-xs text-dark/60 border-t border-beige-dark pt-2">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span>{formatRp(cartSubtotal)}</span>
                  </div>
                  {settings.service_charge_enabled && (
                    <div className="flex justify-between">
                      <span>Biaya Layanan ({settings.service_charge_percent}%)</span>
                      <span>{formatRp(cartServiceAmount)}</span>
                    </div>
                  )}
                  {settings.tax_enabled && (
                    <div className="flex justify-between">
                      <span>Pajak PB1 / PPN ({settings.tax_percent}%)</span>
                      <span>{formatRp(cartTaxAmount)}</span>
                    </div>
                  )}
                </div>
              )}
              <div className="flex items-center justify-between text-sm">
                <span className="text-dark/60 font-medium">Total Pesanan</span>
                <span className="font-bold text-dark text-lg">{formatRp(cartTotal)}</span>
              </div>
              <button
                onClick={() => setStep("confirm")}
                className="w-full bg-primary text-white font-bold py-4 rounded-2xl text-sm hover:bg-primary-deep transition-colors shadow-lg shadow-primary/30"
              >
                Lanjut ke Konfirmasi
              </button>
            </div>
          </div>
        )}

        {step === "confirm" && (
          <div className="flex-1 overflow-y-auto flex flex-col">
            <div className="flex items-center gap-3 px-4 py-3 bg-white border-b border-beige-dark shrink-0">
              <button
                onClick={() => setStep("cart")}
                className="w-8 h-8 rounded-xl border border-beige-dark flex items-center justify-center"
              >
                <X size={16} className="text-dark/60" />
              </button>
              <h2 className="font-bold text-dark">Konfirmasi Pesanan</h2>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
              <div className="bg-white rounded-2xl border border-beige-dark p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-dark/60 uppercase tracking-wide">
                    Meja {tableNumber} · {orderType === "dine-in" ? "Makan di Tempat" : "Bawa Pulang"}
                  </span>
                  <span className="text-xs text-dark/40">{cart.length} menu pilihan</span>
                </div>
                {cart.map(({ item, qty }) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between py-2 border-b border-beige-dark/50 last:border-0"
                  >
                    <span className="text-sm text-dark font-medium">
                      {item.name} ×{qty}
                    </span>
                    <span className="text-sm font-semibold text-dark">
                      {formatRp(item.price * qty)}
                    </span>
                  </div>
                ))}
                {orderNote && (
                  <div className="mt-3 bg-gold/10 rounded-xl p-3">
                    <p className="text-xs text-wood font-semibold mb-0.5">Catatan</p>
                    <p className="text-xs text-dark/70">{orderNote}</p>
                  </div>
                )}
                {(settings.tax_enabled || settings.service_charge_enabled) && (
                  <div className="mt-3 pt-2 border-t border-beige-dark/60 space-y-1 text-xs text-dark/60">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span>{formatRp(cartSubtotal)}</span>
                    </div>
                    {settings.service_charge_enabled && (
                      <div className="flex justify-between">
                        <span>Biaya Layanan ({settings.service_charge_percent}%)</span>
                        <span>{formatRp(cartServiceAmount)}</span>
                      </div>
                    )}
                    {settings.tax_enabled && (
                      <div className="flex justify-between">
                        <span>Pajak PB1 / PPN ({settings.tax_percent}%)</span>
                        <span>{formatRp(cartTaxAmount)}</span>
                      </div>
                    )}
                  </div>
                )}
                <div className="flex items-center justify-between mt-3 pt-3 border-t border-beige-dark">
                  <span className="font-bold text-dark">Total</span>
                  <span className="font-bold text-primary text-lg">{formatRp(cartTotal)}</span>
                </div>
              </div>
              {/* Pilihan Metode Pembayaran */}
              <div className="bg-white rounded-2xl border border-beige-dark p-4 space-y-2.5">
                <p className="text-xs font-bold text-dark uppercase tracking-wide">
                  Pilih Metode Pembayaran
                </p>
                <div className="space-y-2">
                  {settings.enable_cash && (
                    <button
                      type="button"
                      onClick={() => setSelectedPayMethod("cash")}
                      className={`w-full text-left p-3 rounded-xl border transition-all flex items-start gap-3 ${
                        selectedPayMethod === "cash"
                          ? "border-primary bg-primary/5 ring-2 ring-primary/15"
                          : "border-beige-dark hover:border-primary/40"
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          selectedPayMethod === "cash"
                            ? "bg-primary text-white"
                            : "bg-beige text-dark/60"
                        }`}
                      >
                        <Banknote size={17} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-dark">Tunai (Bayar di Kasir)</p>
                        <p className="text-[11px] text-dark/55 leading-snug mt-0.5">
                          Dapatkan <strong>QR Code Pembayaran</strong> untuk dibawa & ditunjukkan
                          saat membayar di meja kasir.
                        </p>
                      </div>
                    </button>
                  )}

                  {settings.enable_qris && (
                    <button
                      type="button"
                      onClick={() => setSelectedPayMethod("qris")}
                      className={`w-full text-left p-3 rounded-xl border transition-all flex items-start gap-3 ${
                        selectedPayMethod === "qris"
                          ? "border-primary bg-primary/5 ring-2 ring-primary/15"
                          : "border-beige-dark hover:border-primary/40"
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          selectedPayMethod === "qris"
                            ? "bg-primary text-white"
                            : "bg-beige text-dark/60"
                        }`}
                      >
                        <QrCode size={17} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-bold text-dark">QRIS (Bayar di Meja)</p>
                          <span className="text-[10px] font-bold bg-success/15 text-success px-1.5 py-0.5 rounded-full">
                            Instan
                          </span>
                        </div>
                        <p className="text-[11px] text-dark/55 leading-snug mt-0.5">
                          Scan QRIS langsung via GoPay, OVO, DANA, ShopeePay, atau m-Banking —
                          pelunasan tervalidasi otomatis & di kasir.
                        </p>
                      </div>
                    </button>
                  )}

                  {settings.enable_debit && (
                    <button
                      type="button"
                      onClick={() => setSelectedPayMethod("debit")}
                      className={`w-full text-left p-3 rounded-xl border transition-all flex items-start gap-3 ${
                        selectedPayMethod === "debit"
                          ? "border-primary bg-primary/5 ring-2 ring-primary/15"
                          : "border-beige-dark hover:border-primary/40"
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          selectedPayMethod === "debit"
                            ? "bg-primary text-white"
                            : "bg-beige text-dark/60"
                        }`}
                      >
                        <CreditCard size={17} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-dark">Kartu Debit / EDC (di Kasir)</p>
                        <p className="text-[11px] text-dark/55 leading-snug mt-0.5">
                          Dapatkan <strong>QR Code Tagihan</strong> untuk dibayar menggunakan mesin
                          EDC di kasir.
                        </p>
                      </div>
                    </button>
                  )}
                </div>
                {activePaymentNames.length === 0 && (
                  <p className="text-[11px] text-dark/50">
                    Pembayaran dilakukan di kasir setelah pesanan dibuat.
                  </p>
                )}
              </div>
              {orderError && (
                <div className="bg-danger/10 border border-danger/30 rounded-2xl p-3 text-xs text-danger font-medium">
                  {orderError}
                </div>
              )}
            </div>
            <div className="px-4 pb-6 shrink-0">
              <button
                onClick={handleOrder}
                disabled={submitting}
                className="w-full bg-primary text-white font-bold py-4 rounded-2xl text-sm hover:bg-primary-deep transition-colors shadow-lg shadow-primary/30 disabled:opacity-50"
              >
                {submitting
                  ? "Mengirim Pesanan..."
                  : selectedPayMethod === "qris"
                  ? "Pesan & Tampilkan QRIS"
                  : "Pesan & Dapatkan QR Pembayaran"}
              </button>
            </div>
          </div>
        )}

        {step === "tracking" && (() => {
          const isPaid = trackedOrder?.paymentStatus === "paid";
          const currentMethod = trackedOrder?.paymentMethod || (
            selectedPayMethod === "qris"
              ? "QRIS"
              : selectedPayMethod === "debit"
              ? "Debit"
              : "Cash"
          );
          const paymentCode = trackedOrder?.paymentCode || `PAY-${orderNumber}`;
          const trackedTotal = trackedOrder?.total || cartTotal;
          const displayItems =
            trackedOrder && trackedOrder.items.length > 0
              ? trackedOrder.items
              : cart.map(({ item, qty }) => ({
                  name: item.name,
                  qty,
                  price: item.price,
                }));
          const cashQrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=10&data=${encodeURIComponent(
            paymentCode
          )}`;

          return (
            <div className="flex-1 overflow-y-auto flex flex-col items-center px-5 py-6">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-3 ${
                  isPaid ? "bg-success/15" : "bg-primary/10"
                }`}
              >
                <CheckCircle2
                  size={28}
                  className={isPaid ? "text-success" : "text-primary"}
                />
              </div>
              <h2 className="font-bold text-dark text-lg text-center">
                {isPaid ? "Pembayaran Lunas!" : "Pesanan Diterima!"}
              </h2>
              <p className="text-dark/50 text-xs text-center mt-0.5 mb-2">
                Nomor pesanan Anda
              </p>
              <div className="bg-primary text-white rounded-2xl px-5 py-2 mb-4">
                <span className="text-lg font-bold tracking-widest">{orderNumber}</span>
              </div>

              {/* Kartu Pembayaran & QR Code */}
              <div className="w-full bg-white rounded-2xl border border-beige-dark p-4 mb-4 space-y-3 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-dark uppercase tracking-wide flex items-center gap-1.5">
                    {currentMethod === "QRIS" ? (
                      <QrCode size={14} className="text-primary" />
                    ) : currentMethod === "Debit" ? (
                      <CreditCard size={14} className="text-primary" />
                    ) : (
                      <Banknote size={14} className="text-primary" />
                    )}
                    Pembayaran {currentMethod === "Cash" ? "Tunai" : currentMethod}
                  </span>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                      isPaid
                        ? "bg-success/15 text-success"
                        : "bg-gold/15 text-wood"
                    }`}
                  >
                    {isPaid ? "LUNAS" : "MENUNGGU BAYAR"}
                  </span>
                </div>

                {isPaid ? (
                  <div className="bg-success/10 border border-success/25 rounded-xl p-3.5 text-center space-y-2">
                    <p className="text-xs font-bold text-success">
                      Terima kasih! Pembayaran Anda sebesar {formatRp(trackedTotal)} telah
                      tervalidasi lunas.
                    </p>
                    {trackedOrder && (trackedOrder.changeAmount || 0) > 0 && (
                      <p className="text-xs text-dark/70">
                        Kembalian Tunai:{" "}
                        <strong>{formatRp(trackedOrder.changeAmount || 0)}</strong>
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowReceipt(true)}
                      className="w-full mt-1 inline-flex items-center justify-center gap-1.5 bg-primary text-white text-xs font-bold py-2.5 px-4 rounded-xl hover:bg-primary-deep transition-colors"
                    >
                      <Receipt size={14} />
                      Lihat & Cetak Struk Digital
                    </button>
                  </div>
                ) : currentMethod === "QRIS" ? (
                  <div className="space-y-3">
                    <div className="bg-beige/60 rounded-xl p-3 text-center border border-beige-dark">
                      <div className="flex items-center justify-between text-[11px] text-dark/60 mb-2">
                        <span className="font-bold text-dark truncate">
                          {settings.qris_merchant_name || "SAUNG PETE CINA - QRIS"}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            trackedOrder?.gatewayMode === "simulation"
                              ? "bg-gold/20 text-wood"
                              : "bg-primary/15 text-primary"
                          }`}
                        >
                          {trackedOrder?.gatewayMode === "simulation"
                            ? "Simulasi QRIS"
                            : "Midtrans Sandbox"}
                        </span>
                      </div>

                      {qrisLoading ? (
                        <div className="h-52 flex flex-col items-center justify-center text-xs text-dark/50 gap-2">
                          <RefreshCw size={22} className="animate-spin text-primary" />
                          <span>Menyiapkan QR Code QRIS...</span>
                        </div>
                      ) : trackedOrder?.qrisUrl ? (
                        <img
                          src={trackedOrder.qrisUrl}
                          alt="QR Code QRIS"
                          className="w-52 h-52 mx-auto rounded-xl bg-white p-2 border border-beige-dark shadow-xs object-contain"
                        />
                      ) : (
                        <div className="py-6 space-y-2">
                          <p className="text-xs text-dark/50">QRIS belum dimuat.</p>
                          <button
                            type="button"
                            onClick={() => handleGenerateQris(false)}
                            className="bg-primary text-white text-xs font-bold px-4 py-2 rounded-xl"
                          >
                            Muat QR Code QRIS
                          </button>
                        </div>
                      )}

                      <p className="text-lg font-extrabold text-primary mt-2.5">
                        {formatRp(trackedTotal)}
                      </p>
                      <p className="text-[11px] text-dark/55 mt-0.5 leading-snug">
                        Scan QRIS ini menggunakan GoPay, OVO, DANA, ShopeePay, atau Mobile Banking
                        Anda, lalu pelunasan akan tervalidasi otomatis & di kasir.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleManualCheckPayment}
                        disabled={checkingPay}
                        className="inline-flex items-center justify-center gap-1.5 bg-primary text-white text-xs font-bold py-2.5 px-3 rounded-xl hover:bg-primary-deep transition-colors disabled:opacity-50"
                      >
                        <RefreshCw size={13} className={checkingPay ? "animate-spin" : ""} />
                        {checkingPay ? "Mengecek..." : "Cek Status"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleGenerateQris(true)}
                        disabled={qrisLoading}
                        className="inline-flex items-center justify-center gap-1.5 bg-beige text-dark/70 text-xs font-semibold py-2.5 px-3 rounded-xl hover:bg-beige-dark transition-colors disabled:opacity-50"
                      >
                        <QrCode size={13} />
                        Muat Ulang QR
                      </button>
                    </div>

                    {/* Bantu Pengujian Sandbox / Mode Simulasi */}
                    {trackedOrder?.gatewayMode === "simulation" ? (
                      <button
                        type="button"
                        onClick={handleSimulateQris}
                        disabled={simulatingPay}
                        className="w-full inline-flex items-center justify-center gap-1.5 bg-success/15 text-success border border-success/30 text-xs font-bold py-2.5 px-3 rounded-xl hover:bg-success/20 transition-colors disabled:opacity-50"
                      >
                        <Sparkles size={13} />
                        {simulatingPay
                          ? "Memproses Simulasi..."
                          : "Simulasi Bayar QRIS Sukses (Mode Demo)"}
                      </button>
                    ) : trackedOrder?.qrisUrl ? (
                      <div className="bg-primary/5 border border-primary/15 rounded-xl p-2.5 space-y-1.5 text-[11px]">
                        <p className="font-semibold text-primary">Uji Pembayaran Midtrans Sandbox:</p>
                        <div className="flex items-center gap-1.5">
                          <a
                            href="https://simulator.sandbox.midtrans.com/qris/index"
                            target="_blank"
                            rel="noreferrer"
                            className="flex-1 inline-flex items-center justify-center gap-1 bg-white border border-primary/25 text-primary font-semibold py-1.5 px-2 rounded-lg hover:bg-primary/5"
                          >
                            <ExternalLink size={11} />
                            Buka Simulator Midtrans
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(
                                trackedOrder.qrisUrl || trackedOrder.qrisString || ""
                              );
                              setCopiedQris(true);
                              setTimeout(() => setCopiedQris(false), 1500);
                            }}
                            className="inline-flex items-center gap-1 bg-white border border-beige-dark text-dark/70 font-semibold py-1.5 px-2.5 rounded-lg"
                          >
                            {copiedQris ? <Check size={11} /> : <Copy size={11} />}
                            {copiedQris ? "Disalin" : "Salin URL QR"}
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {payNotice && (
                      <p className="text-[11px] text-center font-medium text-wood bg-gold/10 rounded-xl px-3 py-2">
                        {payNotice}
                      </p>
                    )}
                  </div>
                ) : (
                  /* Metode Tunai / Debit: QR Code Tagihan untuk dibawa ke Kasir */
                  <div className="space-y-3">
                    <div className="bg-beige/60 rounded-xl p-3.5 text-center border border-beige-dark">
                      <p className="text-xs font-bold text-dark mb-2">
                        QR Code Pembayaran Kasir
                      </p>
                      <img
                        src={cashQrImgUrl}
                        alt={`QR Pembayaran ${paymentCode}`}
                        className="w-48 h-48 mx-auto rounded-xl bg-white p-2 border border-beige-dark shadow-xs"
                      />
                      <div className="mt-2.5 inline-block bg-white border border-beige-dark rounded-lg px-3 py-1">
                        <span className="font-mono text-xs font-bold text-dark tracking-wider">
                          {paymentCode}
                        </span>
                      </div>
                      <p className="text-lg font-extrabold text-primary mt-2">
                        {formatRp(trackedTotal)}
                      </p>
                      <p className="text-[11px] text-dark/60 mt-1 leading-snug">
                        Bawa & tunjukkan <strong>QR Code Pembayaran</strong> ini ke meja Kasir
                        untuk melakukan pembayaran{" "}
                        <strong>{currentMethod === "Debit" ? "Debit / EDC" : "Tunai"}</strong>.
                      </p>
                    </div>

                    {settings.enable_qris && (
                      <button
                        type="button"
                        onClick={() => handleGenerateQris(false)}
                        disabled={qrisLoading}
                        className="w-full inline-flex items-center justify-center gap-1.5 bg-primary/10 text-primary text-xs font-bold py-2.5 px-3 rounded-xl hover:bg-primary/15 transition-colors"
                      >
                        <QrCode size={13} />
                        {qrisLoading ? "Menyiapkan QRIS..." : "Ingin Bayar Langsung via QRIS?"}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Status Masak Dapur */}
              <div className="w-full bg-white rounded-2xl border border-beige-dark p-4 space-y-3.5">
                <h3 className="font-bold text-dark text-sm">Status Pesanan Dapur</h3>
                {STATUS_STEPS.map((s, i) => {
                  const done = i < orderStatus;
                  const active =
                    i === orderStatus - 1 ||
                    (orderStatus >= STATUS_STEPS.length && i === STATUS_STEPS.length - 1);
                  return (
                    <div key={s.key} className="flex items-center gap-3">
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all ${
                          done || active ? "bg-primary text-white" : "bg-beige-dark text-dark/30"
                        } ${active ? "ring-4 ring-primary/20 scale-110" : ""}`}
                      >
                        <s.icon size={15} />
                      </div>
                      <div className="flex-1">
                        <p
                          className={`text-sm font-semibold ${
                            done || active ? "text-dark" : "text-dark/30"
                          }`}
                        >
                          {s.label}
                        </p>
                      </div>
                      {active && (
                        <div className="flex gap-0.5">
                          {[0, 1, 2].map((d) => (
                            <div
                              key={d}
                              className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce"
                              style={{ animationDelay: `${d * 150}ms` }}
                            />
                          ))}
                        </div>
                      )}
                      {done && i < orderStatus - 1 && (
                        <CheckCircle2 size={16} className="text-success" />
                      )}
                    </div>
                  );
                })}
              </div>

              {displayItems.length > 0 && (
                <div className="mt-4 w-full bg-white rounded-2xl border border-beige-dark p-4">
                  <h3 className="font-bold text-dark text-sm mb-2">Ringkasan Pesanan</h3>
                  {displayItems.map((it, idx) => (
                    <div key={idx} className="flex justify-between text-sm py-1">
                      <span className="text-dark/70">
                        {it.name} ×{it.qty}
                      </span>
                      <span className="font-medium text-dark">
                        {formatRp(it.price * it.qty)}
                      </span>
                    </div>
                  ))}
                  <div className="border-t border-beige-dark mt-2 pt-2 flex justify-between">
                    <span className="font-bold text-dark text-sm">Total</span>
                    <span className="font-bold text-primary">{formatRp(trackedTotal)}</span>
                  </div>
                </div>
              )}

              {lockedByOther ? (
                <button
                  onClick={() => setStep("menu")}
                  className="mt-4 w-full border border-primary text-primary font-semibold py-3 rounded-2xl text-sm hover:bg-primary/5 transition-colors"
                >
                  Kembali ke Info Meja
                </button>
              ) : (
                <button
                  onClick={async () => {
                    await initOrRenewSession(true);
                    setCart([]);
                    setTrackedOrder(null);
                    setPayNotice(null);
                    setStep("menu");
                    setOrderStatus(1);
                    setOrderNote("");
                  }}
                  className="mt-4 w-full border border-primary text-primary font-semibold py-3 rounded-2xl text-sm hover:bg-primary/5 transition-colors"
                >
                  Tambah Pesanan Lagi (+{sessionDurationMinutes} Menit Sesi)
                </button>
              )}
            </div>
          );
        })()}
          </>
        )}
      </div>

      <ReceiptModal
        orderId={showReceipt ? orderNumber : null}
        onClose={() => setShowReceipt(false)}
      />
    </div>
  );
}

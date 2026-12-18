import { useState, useEffect, useMemo } from "react";
import {
  Store,
  QrCode,
  CreditCard,
  ShieldCheck,
  Save,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Timer,
  Volume2,
  Lock,
  Receipt,
  Smartphone,
  Plus,
  Minus,
  KeyRound,
  RefreshCw,
  MapPin,
  Phone,
  Clock,
  Sparkles,
} from "lucide-react";
import {
  api,
  formatRp,
  DEFAULT_RESTAURANT_SETTINGS,
  getCachedSettings,
  type RestaurantSettings,
} from "../lib/api";

type SettingsTab = "profile" | "tables" | "payment" | "account";

interface Props {
  onSettingsSaved?: (settings: RestaurantSettings) => void;
}

export default function SettingsPage({ onSettingsSaved }: Props) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");
  const [form, setForm] = useState<RestaurantSettings>(() => getCachedSettings());
  const [savedSnapshot, setSavedSnapshot] = useState<RestaurantSettings>(() => getCachedSettings());
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [resetting, setResetting] = useState<boolean>(false);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // State khusus ganti password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPass, setChangingPass] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getSettings()
      .then((res) => {
        if (active && res.settings) {
          setForm(res.settings);
          setSavedSnapshot(res.settings);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const hasChanges = useMemo(() => {
    return JSON.stringify({ ...form, updated_at: undefined }) !==
      JSON.stringify({ ...savedSnapshot, updated_at: undefined });
  }, [form, savedSnapshot]);

  const updateField = <K extends keyof RestaurantSettings>(
    key: K,
    value: RestaurantSettings[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const showNotice = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const handleSave = async () => {
    if (!form.enable_cash && !form.enable_debit && !form.enable_qris) {
      showNotice(
        "error",
        "Minimal satu metode pembayaran (Cash, Debit, atau QRIS) wajib diaktifkan."
      );
      setActiveTab("payment");
      return;
    }

    setSaving(true);
    try {
      const res = await api.updateSettings(form);
      setForm(res.settings);
      setSavedSnapshot(res.settings);
      onSettingsSaved?.(res.settings);
      showNotice("success", res.message || "Pengaturan berhasil disimpan dan diterapkan.");
    } catch (err: any) {
      showNotice("error", err?.message || "Gagal menyimpan pengaturan.");
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    setResetting(true);
    try {
      const res = await api.resetSettings();
      setForm(res.settings);
      setSavedSnapshot(res.settings);
      setConfirmReset(false);
      onSettingsSaved?.(res.settings);
      showNotice("success", res.message || "Pengaturan berhasil dikembalikan ke bawaan.");
    } catch (err: any) {
      showNotice("error", err?.message || "Gagal mereset pengaturan.");
    } finally {
      setResetting(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 8 || newPassword.length > 16) {
      showNotice("error", "Kata sandi baru harus terdiri dari 8-16 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      showNotice("error", "Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setChangingPass(true);
    try {
      const res = await api.changeAdminPassword({
        current_password: currentPassword || undefined,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showNotice("success", res.message || "Kata sandi Admin berhasil diperbarui.");
    } catch (err: any) {
      showNotice("error", err?.message || "Gagal memperbarui kata sandi.");
    } finally {
      setChangingPass(false);
    }
  };

  const playTestNotificationSound = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = "sine";
      osc2.type = "triangle";
      osc1.frequency.setValueAtTime(587.33, now); // D5
      osc1.frequency.setValueAtTime(880, now + 0.14); // A5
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
    } catch {
      showNotice("error", "Browser tidak mendukung pemutaran audio otomatis.");
    }
  };

  // Simulasi perhitungan struk di Live Preview
  const sampleSubtotal = 106000; // Contoh: Nasi Liwet Komplit x2 (90.000) + Es Teh Manis x2 (16.000)
  const sampleService = form.service_charge_enabled
    ? Math.round(sampleSubtotal * (Number(form.service_charge_percent || 0) / 100))
    : 0;
  const sampleTax = form.tax_enabled
    ? Math.round(sampleSubtotal * (Number(form.tax_percent || 0) / 100))
    : 0;
  const sampleGrandTotal = sampleSubtotal + sampleService + sampleTax;

  const activePaymentMethods = [
    form.enable_cash ? "Cash" : null,
    form.enable_debit ? "Debit" : null,
    form.enable_qris ? "QRIS" : null,
  ].filter(Boolean) as string[];

  const TABS: {
    id: SettingsTab;
    label: string;
    desc: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
  }[] = [
    {
      id: "profile",
      label: "Profil Restoran",
      desc: "Identitas, jam buka & status order",
      icon: Store,
    },
    {
      id: "tables",
      label: "Meja & Sesi QR",
      desc: "Timer sesi, jumlah meja & proteksi",
      icon: QrCode,
    },
    {
      id: "payment",
      label: "Pembayaran & Pajak",
      desc: "Metode bayar, QRIS, PPN & layanan",
      icon: CreditCard,
    },
    {
      id: "account",
      label: "Akun & Sistem",
      desc: "Profil admin, password & notifikasi",
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="h-full overflow-y-auto bg-beige px-4 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-5">
      {/* Top Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold text-dark font-serif">
              Pengaturan Restoran & Sistem
            </h1>
            <span
              className={`text-xs font-bold px-3 py-1 rounded-full inline-flex items-center gap-1.5 ${
                form.is_ordering_open
                  ? "bg-success/15 text-success"
                  : "bg-danger/15 text-danger"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  form.is_ordering_open ? "bg-success animate-pulse" : "bg-danger"
                }`}
              />
              {form.is_ordering_open ? "Pemesanan QR Buka" : "Pemesanan QR Ditutup"}
            </span>
          </div>
          <p className="text-dark/50 text-xs sm:text-sm mt-1">
            Konfigurasi terpusat untuk antarmuka pelanggan QR, manajemen sesi meja, perhitungan
            struk kasir, dan keamanan panel admin
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
          {confirmReset ? (
            <div className="flex items-center justify-between sm:justify-start gap-1.5 bg-white border border-danger/30 rounded-xl px-3 py-1.5 shadow-sm w-full sm:w-auto">
              <span className="text-xs font-semibold text-danger">Reset ke awal?</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={handleResetDefault}
                  disabled={resetting}
                  className="bg-danger text-white text-xs font-bold px-2.5 py-1 rounded-lg hover:bg-danger/90 transition-colors disabled:opacity-50"
                >
                  {resetting ? "Mereset..." : "Ya, Reset"}
                </button>
                <button
                  onClick={() => setConfirmReset(false)}
                  className="text-xs font-semibold text-dark/50 hover:text-dark px-2 py-1"
                >
                  Batal
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setConfirmReset(true)}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 bg-white border border-beige-dark text-dark/60 hover:text-dark text-xs font-semibold px-3.5 py-2.5 rounded-xl hover:bg-beige/50 transition-colors"
            >
              <RotateCcw size={14} />
              Reset Default
            </button>
          )}

          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 bg-primary text-white text-xs font-bold px-4 py-2.5 rounded-xl hover:bg-primary-deep transition-colors shadow-sm disabled:opacity-50"
          >
            {saving ? (
              <RefreshCw size={14} className="animate-spin" />
            ) : (
              <Save size={14} />
            )}
            {saving ? "Menyimpan..." : "Simpan Pengaturan"}
            {hasChanges && !saving && (
              <span className="w-2 h-2 rounded-full bg-gold" title="Ada perubahan belum disimpan" />
            )}
          </button>
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`rounded-2xl px-4 py-3 border flex items-center justify-between text-xs font-semibold shadow-sm ${
            toast.type === "success"
              ? "bg-success/10 border-success/25 text-success"
              : "bg-danger/10 border-danger/25 text-danger"
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{toast.text}</span>
          </div>
          <button
            onClick={() => setToast(null)}
            className="opacity-60 hover:opacity-100 text-sm leading-none px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2.5 sm:gap-3.5 p-2.5 sm:p-3.5 rounded-2xl border text-left transition-all ${
                active
                  ? "bg-primary text-white border-primary shadow-sm"
                  : "bg-white text-dark border-beige-dark hover:border-primary/40"
              }`}
            >
              <div
                className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  active ? "bg-white/15 text-white" : "bg-primary/10 text-primary"
                }`}
              >
                <tab.icon size={17} />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold leading-tight truncate">{tab.label}</p>
                <p
                  className={`text-[10px] sm:text-[11px] mt-0.5 truncate ${
                    active ? "text-white/75" : "text-dark/45"
                  }`}
                >
                  {tab.desc}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-beige-dark p-10 text-center text-sm text-dark/40">
          Memuat konfigurasi restoran...
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left Column: Active Settings Form (7 cols) */}
          <div className="xl:col-span-7 space-y-5">
            {/* TAB 1: PROFIL & OPERASIONAL RESTORAN */}
            {activeTab === "profile" && (
              <div className="space-y-4">
                {/* Sakelar Buka / Tutup Pemesanan QR */}
                <div
                  className={`rounded-2xl border p-5 transition-colors ${
                    form.is_ordering_open
                      ? "bg-white border-beige-dark"
                      : "bg-danger/5 border-danger/30"
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
                        Kontrol Operasional Utama
                      </span>
                      <h3 className="text-base font-bold text-dark mt-0.5">
                        Terima Pesanan Mandiri via QR Code Meja
                      </h3>
                      <p className="text-xs text-dark/55 mt-1 leading-relaxed">
                        Saat dinonaktifkan, pelanggan yang memindai QR Code meja akan melihat
                        pemberitahuan bahwa pemesanan sedang ditutup sementara.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateField("is_ordering_open", !form.is_ordering_open)}
                      className={`w-14 h-8 rounded-full transition-colors p-1 shrink-0 flex items-center ${
                        form.is_ordering_open ? "bg-success justify-end" : "bg-dark/20 justify-start"
                      }`}
                    >
                      <span className="w-6 h-6 rounded-full bg-white shadow-sm block" />
                    </button>
                  </div>
                </div>

                {/* Form Identitas Restoran */}
                <div className="bg-white rounded-2xl border border-beige-dark p-5 space-y-4">
                  <div className="border-b border-beige-dark pb-3">
                    <h2 className="text-base font-bold text-dark">
                      Identitas & Informasi Restoran
                    </h2>
                    <p className="text-xs text-dark/50 mt-0.5">
                      Ditampilkan pada layar pemesanan pelanggan, header laporan, dan struk kasir
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                        Nama Restoran
                      </label>
                      <input
                        type="text"
                        value={form.restaurant_name}
                        onChange={(e) => updateField("restaurant_name", e.target.value)}
                        placeholder="Saung Pete Cina"
                        className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                        Tagline / Slogan
                      </label>
                      <input
                        type="text"
                        value={form.tagline}
                        onChange={(e) => updateField("tagline", e.target.value)}
                        placeholder="Masakan Nusantara & Sunda Autentik"
                        className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                      Pesan Sambutan di Layar QR Pelanggan
                    </label>
                    <input
                      type="text"
                      value={form.welcome_message}
                      onChange={(e) => updateField("welcome_message", e.target.value)}
                      placeholder="Silakan pilih menu dan pesan langsung dari meja Anda"
                      className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white transition-colors"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                        Nomor Telepon / WhatsApp
                      </label>
                      <div className="relative">
                        <Phone
                          size={14}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark/35"
                        />
                        <input
                          type="text"
                          value={form.phone}
                          onChange={(e) => updateField("phone", e.target.value)}
                          placeholder="0812-8899-7766"
                          className="w-full rounded-xl border border-beige-dark bg-beige/60 pl-9 pr-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white transition-colors"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                        Jam Operasional
                      </label>
                      <div className="relative">
                        <Clock
                          size={14}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark/35"
                        />
                        <input
                          type="text"
                          value={form.opening_hours}
                          onChange={(e) => updateField("opening_hours", e.target.value)}
                          placeholder="Setiap Hari, 10:00 - 22:00 WIB"
                          className="w-full rounded-xl border border-beige-dark bg-beige/60 pl-9 pr-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white transition-colors"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                      Alamat Lengkap Restoran
                    </label>
                    <div className="relative">
                      <MapPin size={14} className="absolute left-3.5 top-3 text-dark/35" />
                      <textarea
                        rows={2}
                        value={form.address}
                        onChange={(e) => updateField("address", e.target.value)}
                        placeholder="Jl. Raya Pete Cina No. 18, Bogor, Jawa Barat"
                        className="w-full rounded-xl border border-beige-dark bg-beige/60 pl-9 pr-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white transition-colors resize-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                      Catatan Kaki Struk Pembayaran (Receipt Footer)
                    </label>
                    <textarea
                      rows={2}
                      value={form.receipt_footer}
                      onChange={(e) => updateField("receipt_footer", e.target.value)}
                      placeholder="Terima kasih telah berkunjung ke Saung Pete Cina!"
                      className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white transition-colors resize-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: MEJA & SESI QR CODE */}
            {activeTab === "tables" && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-beige-dark p-5 space-y-5">
                  <div className="border-b border-beige-dark pb-3">
                    <h2 className="text-base font-bold text-dark">
                      Batas Waktu Sesi & Kapasitas Meja QR
                    </h2>
                    <p className="text-xs text-dark/50 mt-0.5">
                      Atur berapa lama meja dikunci saat pelanggan memilih menu dan jumlah meja
                      aktif yang terhubung dengan token QR
                    </p>
                  </div>

                  {/* Durasi Sesi QR */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-dark flex items-center gap-1.5">
                        <Timer size={15} className="text-primary" />
                        Durasi Timer Sesi Pemesanan QR (Menit)
                      </label>
                      <span className="text-xs font-bold text-primary bg-primary/10 px-2.5 py-1 rounded-full">
                        {form.session_duration_minutes} Menit
                      </span>
                    </div>
                    <p className="text-xs text-dark/50 leading-relaxed">
                      Jika pelanggan belum menyelesaikan checkout setelah waktu ini berakhir, sesi
                      meja otomatis kedaluwarsa agar meja tidak terkunci permanen.
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {[10, 15, 20, 30, 45, 60].map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => updateField("session_duration_minutes", mins)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                            form.session_duration_minutes === mins
                              ? "bg-primary text-white border-primary shadow-sm"
                              : "bg-beige/60 text-dark/70 border-beige-dark hover:border-primary/40"
                          }`}
                        >
                          {mins} Menit
                        </button>
                      ))}
                      <div className="flex items-center gap-1.5 ml-auto">
                        <input
                          type="number"
                          min={1}
                          max={180}
                          value={form.session_duration_minutes}
                          onChange={(e) =>
                            updateField(
                              "session_duration_minutes",
                              Math.max(1, Math.min(180, Number(e.target.value) || 15))
                            )
                          }
                          className="w-20 rounded-xl border border-beige-dark bg-beige/60 px-3 py-2 text-xs font-bold text-dark text-center outline-none focus:border-primary"
                        />
                        <span className="text-xs text-dark/50 font-medium">mnt</span>
                      </div>
                    </div>
                  </div>

                  {/* Jumlah Total Meja */}
                  <div className="border-t border-beige-dark pt-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="max-w-md">
                      <p className="text-xs font-bold text-dark">
                        Jumlah Total Meja Aktif (Auto-Sync QR Token)
                      </p>
                      <p className="text-xs text-dark/50 mt-0.5 leading-relaxed">
                        Menambah jumlah meja akan otomatis membuat nomor meja baru beserta kode QR
                        acak unik di halaman <strong>Meja & QR Code</strong>.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 bg-beige rounded-2xl p-1.5 border border-beige-dark">
                      <button
                        type="button"
                        onClick={() =>
                          updateField("total_tables", Math.max(1, form.total_tables - 1))
                        }
                        className="w-8 h-8 rounded-xl bg-white border border-beige-dark flex items-center justify-center text-dark hover:text-primary transition-colors shadow-sm"
                      >
                        <Minus size={14} />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={form.total_tables}
                        onChange={(e) =>
                          updateField(
                            "total_tables",
                            Math.max(1, Math.min(100, Number(e.target.value) || 1))
                          )
                        }
                        className="w-16 text-center font-bold text-sm text-dark bg-transparent outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateField("total_tables", Math.min(100, form.total_tables + 1))
                        }
                        className="w-8 h-8 rounded-xl bg-primary text-white flex items-center justify-center hover:bg-primary-deep transition-colors shadow-sm"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Aturan Proteksi Sesi & Tipe Order */}
                <div className="bg-white rounded-2xl border border-beige-dark p-5 space-y-4">
                  <div className="border-b border-beige-dark pb-3">
                    <h2 className="text-base font-bold text-dark">
                      Aturan Keamanan Sesi & Tipe Pemesanan
                    </h2>
                    <p className="text-xs text-dark/50 mt-0.5">
                      Cegah tabrakan pesanan antar meja dan atur perilaku otomatis saat pesanan
                      selesai
                    </p>
                  </div>

                  {[
                    {
                      key: "strict_session_lock" as const,
                      title: "Kunci Sesi Meja Ketat (Strict Session Lock)",
                      desc: "Saat aktif, meja yang sedang digunakan akan terkunci pada perangkat pemesan pertama sehingga pelanggan/perangkat lain tidak bisa mengirim pesanan bertabrakan.",
                    },
                    {
                      key: "auto_release_table" as const,
                      title: "Bebaskan Sesi Meja Otomatis Saat Pesanan Selesai",
                      desc: "Otomatis mengubah status meja kembali menjadi 'Tersedia' dan menghapus kunci sesi segera setelah pesanan dibayar atau diselesaikan kasir.",
                    },
                    {
                      key: "allow_takeaway_qr" as const,
                      title: "Izinkan Opsi Bawa Pulang (Takeaway) di Pemesanan QR",
                      desc: "Memberikan pilihan kepada pelanggan di meja untuk memesan makanan dengan tipe 'Makan di Tempat' maupun 'Bawa Pulang'.",
                    },
                  ].map((rule) => (
                    <div
                      key={rule.key}
                      className="flex items-center justify-between gap-4 py-2 border-b border-beige-dark/60 last:border-0"
                    >
                      <div>
                        <p className="text-sm font-bold text-dark">{rule.title}</p>
                        <p className="text-xs text-dark/50 mt-0.5 leading-relaxed">{rule.desc}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => updateField(rule.key, !form[rule.key])}
                        className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 flex items-center ${
                          form[rule.key] ? "bg-primary justify-end" : "bg-dark/20 justify-start"
                        }`}
                      >
                        <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 3: PEMBAYARAN & PAJAK */}
            {activeTab === "payment" && (
              <div className="space-y-4">
                {/* Metode Pembayaran Aktif */}
                <div className="bg-white rounded-2xl border border-beige-dark p-5 space-y-4">
                  <div className="border-b border-beige-dark pb-3">
                    <h2 className="text-base font-bold text-dark">
                      Metode Pembayaran yang Diterima
                    </h2>
                    <p className="text-xs text-dark/50 mt-0.5">
                      Pilih metode pembayaran yang ditampilkan kepada pelanggan dan tersedia saat
                      konfirmasi pembayaran di Kasir
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      {
                        key: "enable_cash" as const,
                        label: "Tunai (Cash)",
                        sub: "Pembayaran uang tunai di kasir",
                      },
                      {
                        key: "enable_debit" as const,
                        label: "Kartu Debit / EDC",
                        sub: "Mesin EDC bank di meja kasir",
                      },
                      {
                        key: "enable_qris" as const,
                        label: "QRIS Restoran",
                        sub: "Scan kode QRIS semua e-wallet & bank",
                      },
                    ].map((m) => {
                      const active = form[m.key];
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => updateField(m.key, !active)}
                          className={`p-4 rounded-2xl border text-left transition-all flex flex-col justify-between gap-3 ${
                            active
                              ? "bg-primary/5 border-primary text-dark shadow-sm"
                              : "bg-beige/40 border-beige-dark text-dark/45"
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <span className="text-sm font-bold">{m.label}</span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                active
                                  ? "bg-primary text-white"
                                  : "bg-dark/10 text-dark/40"
                              }`}
                            >
                              {active ? "Aktif" : "Nonaktif"}
                            </span>
                          </div>
                          <p className="text-xs text-dark/50 leading-snug">{m.sub}</p>
                        </button>
                      );
                    })}
                  </div>

                  {/* Detail Merchant QRIS */}
                  {form.enable_qris && (
                    <div className="mt-3 pt-4 border-t border-beige-dark grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                          Nama Merchant QRIS
                        </label>
                        <input
                          type="text"
                          value={form.qris_merchant_name}
                          onChange={(e) => updateField("qris_merchant_name", e.target.value)}
                          placeholder="SAUNG PETE CINA - QRIS"
                          className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                          NMID (National Merchant ID)
                        </label>
                        <input
                          type="text"
                          value={form.qris_nmid}
                          onChange={(e) => updateField("qris_nmid", e.target.value)}
                          placeholder="ID102003004005"
                          className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm font-mono text-dark outline-none focus:border-primary focus:bg-white"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Pajak & Service Charge */}
                <div className="bg-white rounded-2xl border border-beige-dark p-5 space-y-4">
                  <div className="border-b border-beige-dark pb-3">
                    <h2 className="text-base font-bold text-dark">
                      Pajak Restoran (PB1 / PPN) & Biaya Layanan
                    </h2>
                    <p className="text-xs text-dark/50 mt-0.5">
                      Otomatis dihitung pada ringkasan keranjang pelanggan, total pesanan baru, dan
                      rincian struk pembayaran
                    </p>
                  </div>

                  {/* Pajak Restoran */}
                  <div className="p-4 rounded-2xl bg-beige/50 border border-beige-dark space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-bold text-dark">
                          Pajak Restoran / PB1 (PPN)
                        </p>
                        <p className="text-xs text-dark/50 mt-0.5">
                          Tambahkan persentase pajak restoran secara otomatis di atas subtotal menu
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => updateField("tax_enabled", !form.tax_enabled)}
                        className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 flex items-center ${
                          form.tax_enabled ? "bg-primary justify-end" : "bg-dark/20 justify-start"
                        }`}
                      >
                        <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                      </button>
                    </div>

                    {form.tax_enabled && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-beige-dark/60">
                        <span className="text-xs font-semibold text-dark/60">Besaran Pajak:</span>
                        {[10, 11].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => updateField("tax_percent", pct)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                              Number(form.tax_percent) === pct
                                ? "bg-primary text-white border-primary"
                                : "bg-white text-dark/70 border-beige-dark"
                            }`}
                          >
                            {pct}%
                          </button>
                        ))}
                        <div className="flex items-center gap-1.5 ml-auto">
                          <input
                            type="number"
                            min={0}
                            max={50}
                            step={0.5}
                            value={form.tax_percent}
                            onChange={(e) =>
                              updateField(
                                "tax_percent",
                                Math.max(0, Math.min(50, Number(e.target.value) || 0))
                              )
                            }
                            className="w-20 rounded-xl border border-beige-dark bg-white px-3 py-1.5 text-xs font-bold text-dark text-center outline-none focus:border-primary"
                          />
                          <span className="text-xs font-bold text-dark/60">%</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Biaya Layanan / Service Charge */}
                  <div className="p-4 rounded-2xl bg-beige/50 border border-beige-dark space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-bold text-dark">
                          Biaya Layanan (Service Charge)
                        </p>
                        <p className="text-xs text-dark/50 mt-0.5">
                          Tambahkan persentase biaya pelayanan restoran pada tagihan pesanan
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateField("service_charge_enabled", !form.service_charge_enabled)
                        }
                        className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 flex items-center ${
                          form.service_charge_enabled
                            ? "bg-primary justify-end"
                            : "bg-dark/20 justify-start"
                        }`}
                      >
                        <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                      </button>
                    </div>

                    {form.service_charge_enabled && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-beige-dark/60">
                        <span className="text-xs font-semibold text-dark/60">
                          Besaran Service Charge:
                        </span>
                        {[3, 5, 7].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => updateField("service_charge_percent", pct)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                              Number(form.service_charge_percent) === pct
                                ? "bg-primary text-white border-primary"
                                : "bg-white text-dark/70 border-beige-dark"
                            }`}
                          >
                            {pct}%
                          </button>
                        ))}
                        <div className="flex items-center gap-1.5 ml-auto">
                          <input
                            type="number"
                            min={0}
                            max={30}
                            step={0.5}
                            value={form.service_charge_percent}
                            onChange={(e) =>
                              updateField(
                                "service_charge_percent",
                                Math.max(0, Math.min(30, Number(e.target.value) || 0))
                              )
                            }
                            className="w-20 rounded-xl border border-beige-dark bg-white px-3 py-1.5 text-xs font-bold text-dark text-center outline-none focus:border-primary"
                          />
                          <span className="text-xs font-bold text-dark/60">%</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: AKUN, KEAMANAN & SISTEM */}
            {activeTab === "account" && (
              <div className="space-y-4">
                {/* Profil Admin */}
                <div className="bg-white rounded-2xl border border-beige-dark p-5 space-y-4">
                  <div className="border-b border-beige-dark pb-3">
                    <h2 className="text-base font-bold text-dark">
                      Profil Akun Admin & Tampilan Sidebar
                    </h2>
                    <p className="text-xs text-dark/50 mt-0.5">
                      Informasi identitas pengelola yang tampil di pojok kiri bawah Sidebar Admin
                      Panel
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                        Nama Tampilan
                      </label>
                      <input
                        type="text"
                        value={form.admin_display_name}
                        onChange={(e) => updateField("admin_display_name", e.target.value)}
                        placeholder="Pemilik Saung"
                        className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                        Email Admin
                      </label>
                      <input
                        type="email"
                        value={form.admin_email}
                        onChange={(e) => updateField("admin_email", e.target.value)}
                        placeholder="admin@saungpetecina.com"
                        className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                        Label Jabatan
                      </label>
                      <input
                        type="text"
                        value={form.admin_role_label}
                        onChange={(e) => updateField("admin_role_label", e.target.value)}
                        placeholder="Admin Restoran"
                        className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Notifikasi & Auto-Refresh */}
                <div className="bg-white rounded-2xl border border-beige-dark p-5 space-y-4">
                  <div className="border-b border-beige-dark pb-3">
                    <h2 className="text-base font-bold text-dark">
                      Notifikasi Pesanan & Interval Sinkronisasi
                    </h2>
                    <p className="text-xs text-dark/50 mt-0.5">
                      Pengaturan peringatan suara pesanan masuk dan frekuensi pembaruan data
                      real-time
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 py-1">
                    <div>
                      <p className="text-sm font-bold text-dark flex items-center gap-1.5">
                        <Volume2 size={15} className="text-primary" />
                        Suara Notifikasi Pesanan Baru
                      </p>
                      <p className="text-xs text-dark/50 mt-0.5">
                        Bunyikan nada peringatan saat ada pesanan baru masuk dari meja pelanggan
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={playTestNotificationSound}
                        className="text-xs font-semibold text-primary bg-primary/10 hover:bg-primary/15 px-3 py-1.5 rounded-xl transition-colors"
                      >
                        Tes Suara
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateField("sound_notification", !form.sound_notification)
                        }
                        className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 flex items-center ${
                          form.sound_notification
                            ? "bg-primary justify-end"
                            : "bg-dark/20 justify-start"
                        }`}
                      >
                        <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                      </button>
                    </div>
                  </div>

                  <div className="border-t border-beige-dark pt-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-bold text-dark">
                        Interval Auto-Refresh Dashboard & Meja
                      </p>
                      <p className="text-xs text-dark/50 mt-0.5">
                        Frekuensi sinkronisasi status meja dan antrean pesanan secara berkala
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[3, 5, 10, 15, 30].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => updateField("auto_refresh_seconds", sec)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                            form.auto_refresh_seconds === sec
                              ? "bg-primary text-white border-primary"
                              : "bg-beige/60 text-dark/70 border-beige-dark"
                          }`}
                        >
                          {sec} dtk
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Ganti Kata Sandi Admin */}
                <form
                  onSubmit={handlePasswordChange}
                  className="bg-white rounded-2xl border border-beige-dark p-5 space-y-4"
                >
                  <div className="border-b border-beige-dark pb-3 flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-bold text-dark flex items-center gap-2">
                        <KeyRound size={16} className="text-wood" />
                        Ubah Kata Sandi Admin
                      </h2>
                      <p className="text-xs text-dark/50 mt-0.5">
                        Perbarui kata sandi keamanan untuk login akun pengelola di database
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                        Kata Sandi Saat Ini (Opsional)
                      </label>
                      <input
                        type="password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                        Kata Sandi Baru
                      </label>
                      <input
                        type="password"
                        minLength={8}
                        maxLength={16}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="8-16 karakter"
                        className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                        Konfirmasi Kata Sandi Baru
                      </label>
                      <input
                        type="password"
                        minLength={8}
                        maxLength={16}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Ulangi kata sandi baru"
                        className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={changingPass || !newPassword}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-wood text-white text-xs font-bold px-4 py-2.5 rounded-xl hover:bg-wood/90 transition-colors disabled:opacity-40"
                    >
                      <Lock size={13} />
                      {changingPass ? "Memperbarui Sandi..." : "Perbarui Kata Sandi"}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>

          {/* Right Column: Live Interactive Preview Panel (5 cols) */}
          <div className="xl:col-span-5 space-y-4">
            {/* Pratinjau 1: Tampilan Layar QR Pelanggan */}
            <div className="bg-white rounded-2xl border border-beige-dark p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Smartphone size={16} className="text-primary" />
                  <h3 className="text-sm font-bold text-dark">
                    Pratinjau Langsung: Layar QR Pelanggan
                  </h3>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary bg-primary/10 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                  <Sparkles size={10} />
                  Live Preview
                </span>
              </div>

              {/* Simulasi Header Mobile CustomerOrder */}
              <div className="rounded-2xl overflow-hidden border border-beige-dark shadow-sm bg-beige">
                <div className="bg-primary text-white p-4">
                  <div className="flex items-center justify-between mb-1">
                    <div>
                      <p className="text-[11px] text-soft-green font-semibold tracking-widest uppercase">
                        {form.restaurant_name || DEFAULT_RESTAURANT_SETTINGS.restaurant_name}
                      </p>
                      <h4 className="text-base font-bold leading-tight mt-0.5">
                        Selamat Datang!
                      </h4>
                    </div>
                    <div className="bg-white/10 rounded-xl px-3 py-1.5 text-center border border-white/20">
                      <p className="text-[9px] text-soft-green font-medium">MEJA</p>
                      <p className="text-lg font-bold leading-none">5</p>
                    </div>
                  </div>
                  <p className="text-xs text-white/70 mt-0.5">
                    {form.welcome_message || DEFAULT_RESTAURANT_SETTINGS.welcome_message}
                  </p>

                  <div className="mt-2.5 rounded-xl px-3 py-1.5 flex items-center justify-between text-xs font-medium bg-white/10 border border-white/15 text-white/90">
                    <span className="flex items-center gap-1.5">
                      <Timer size={12} className="text-soft-green" />
                      <span>Batas Waktu Pemesanan:</span>
                    </span>
                    <span className="font-mono font-bold">
                      {String(form.session_duration_minutes).padStart(2, "0")}:00
                    </span>
                  </div>
                </div>

                {/* Status Bar / Info di Bawah Header */}
                <div className="p-3.5 space-y-2 text-xs">
                  {!form.is_ordering_open ? (
                    <div className="bg-danger/10 border border-danger/30 text-danger rounded-xl p-3 font-semibold text-center">
                      Pemesanan QR Sedang Ditutup Sementara ({form.opening_hours})
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl p-2.5 border border-beige-dark">
                      <span className="text-dark/60 font-medium">Opsi Pesanan QR:</span>
                      <div className="flex items-center gap-1.5">
                        <span className="bg-primary/10 text-primary font-bold px-2 py-0.5 rounded-lg text-[11px]">
                          Makan di Tempat
                        </span>
                        {form.allow_takeaway_qr && (
                          <span className="bg-wood/15 text-wood font-bold px-2 py-0.5 rounded-lg text-[11px]">
                            Bawa Pulang
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-dark/55 px-1">
                    <span>Kapasitas: {form.total_tables} Meja QR</span>
                    <span>
                      Proteksi:{" "}
                      {form.strict_session_lock ? "Kunci Sesi Ketat" : "Multi-Perangkat"}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Pratinjau 2: Simulasi Struk & Perhitungan Pajak */}
            <div className="bg-white rounded-2xl border border-beige-dark p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Receipt size={16} className="text-wood" />
                  <h3 className="text-sm font-bold text-dark">
                    Simulasi Struk & Perhitungan Tagihan
                  </h3>
                </div>
                <span className="text-[11px] text-dark/45 font-medium">Contoh Transaksi</span>
              </div>

              <div className="bg-beige/70 rounded-2xl border border-beige-dark p-4 font-mono text-xs text-dark space-y-2.5">
                <div className="text-center border-b border-dashed border-dark/20 pb-2.5">
                  <p className="font-bold text-sm uppercase">
                    {form.restaurant_name || "Saung Pete Cina"}
                  </p>
                  <p className="text-[11px] text-dark/60 font-sans">{form.tagline}</p>
                  <p className="text-[10px] text-dark/50 mt-1 font-sans">{form.address}</p>
                  <p className="text-[10px] text-dark/50 font-sans">Telp: {form.phone}</p>
                </div>

                <div className="space-y-1 border-b border-dashed border-dark/20 pb-2.5">
                  <div className="flex justify-between">
                    <span>Nasi Liwet Komplit x2</span>
                    <span>{formatRp(90000)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Es Teh Manis x2</span>
                    <span>{formatRp(16000)}</span>
                  </div>
                </div>

                <div className="space-y-1 border-b border-dashed border-dark/20 pb-2.5">
                  <div className="flex justify-between text-dark/70">
                    <span>Subtotal</span>
                    <span>{formatRp(sampleSubtotal)}</span>
                  </div>
                  {form.service_charge_enabled && (
                    <div className="flex justify-between text-dark/70">
                      <span>Biaya Layanan ({form.service_charge_percent}%)</span>
                      <span>{formatRp(sampleService)}</span>
                    </div>
                  )}
                  {form.tax_enabled && (
                    <div className="flex justify-between text-dark/70">
                      <span>Pajak PB1 / PPN ({form.tax_percent}%)</span>
                      <span>{formatRp(sampleTax)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-sm text-primary pt-1">
                    <span>TOTAL BAYAR</span>
                    <span>{formatRp(sampleGrandTotal)}</span>
                  </div>
                </div>

                <div className="text-center space-y-1 pt-0.5 font-sans">
                  <p className="text-[11px] text-dark/60">
                    Metode Diterima:{" "}
                    <strong>
                      {activePaymentMethods.length > 0
                        ? activePaymentMethods.join(" · ")
                        : "Belum dipilih"}
                    </strong>
                  </p>
                  {form.enable_qris && form.qris_merchant_name && (
                    <p className="text-[10px] text-dark/45">
                      QRIS: {form.qris_merchant_name} ({form.qris_nmid})
                    </p>
                  )}
                  <p className="text-[11px] text-dark/70 italic pt-1">
                    &ldquo;{form.receipt_footer}&rdquo;
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

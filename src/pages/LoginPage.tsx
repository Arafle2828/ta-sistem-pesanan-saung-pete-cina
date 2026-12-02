import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  UtensilsCrossed,
  Mail,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  AlertCircle,
  ArrowLeft,
  ShieldCheck,
} from "lucide-react";
import { api, getCachedSettings, getDefaultRouteForRole } from "../lib/api";

interface LoginLocationState {
  from?: string;
  expired?: boolean;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state || {}) as LoginLocationState;

  const [restaurantName] = useState(
    () => getCachedSettings().restaurant_name || "Saung Pete Cina"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [checkingSession, setCheckingSession] = useState(() => Boolean(api.getToken()));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(
    state.expired ? "Sesi login Anda telah berakhir. Silakan masuk kembali." : null
  );

  const resolveDestination = (role: string) => {
    const requested = state.from;
    if (requested && requested !== "/login") {
      if (requested.startsWith("/admin") && role !== "admin") {
        return getDefaultRouteForRole(role);
      }
      if ((requested.startsWith("/kasir") || requested.startsWith("/cashier")) && role === "kitchen") {
        return getDefaultRouteForRole(role);
      }
      return requested;
    }
    return getDefaultRouteForRole(role);
  };

  useEffect(() => {
    const token = api.getToken();
    if (!token) {
      setCheckingSession(false);
      return;
    }

    let active = true;
    api
      .getMe()
      .then((res) => {
        if (!active) return;
        navigate(resolveDestination(res.user.role), { replace: true });
      })
      .catch(() => {
        if (!active) return;
        api.logout();
        setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Email dan kata sandi wajib diisi.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await api.login(email.trim(), password);
      const target = resolveDestination(res.user.role);
      navigate(target, { replace: true });
    } catch (err: any) {
      setError(err?.message || "Email atau kata sandi salah.");
    } finally {
      setSubmitting(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-primary-deep flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-8 h-8 rounded-full border-3 border-white/25 border-t-soft-green animate-spin" />
          <p className="text-sm font-medium text-white/70">Memeriksa sesi aktif...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-primary-deep flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-beige rounded-3xl shadow-2xl border border-white/10 overflow-hidden">
        {/* Header */}
        <div className="bg-primary text-white px-6 pt-7 pb-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center mx-auto mb-3 shadow-sm">
            <UtensilsCrossed size={26} className="text-white" />
          </div>
          <p className="text-[11px] text-soft-green font-semibold tracking-widest uppercase">
            {restaurantName}
          </p>
          <h1 className="text-xl font-bold font-serif mt-1">Login Portal Staf</h1>
          <p className="text-xs text-white/70 mt-1">
            Masuk dengan akun Admin, Kasir, atau Dapur untuk mengakses sistem
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="bg-danger/10 border border-danger/25 text-danger rounded-xl px-3.5 py-2.5 text-xs font-medium flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-dark/70 mb-1.5 block">
              Email Akun Staf
            </label>
            <div className="relative">
              <Mail
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark/35"
              />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@saungpetecina.com"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-beige-dark bg-white text-sm text-dark outline-none focus:border-primary transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-dark/70 mb-1.5 block">
              Kata Sandi
            </label>
            <div className="relative">
              <Lock
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark/35"
              />
              <input
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan kata sandi"
                className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-beige-dark bg-white text-sm text-dark outline-none focus:border-primary transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-dark/40 hover:text-dark/70 p-1"
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-primary text-white font-bold text-sm py-3 rounded-xl hover:bg-primary-deep transition-colors shadow-md shadow-primary/25 flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <LogIn size={16} />
            <span>{submitting ? "Memverifikasi..." : "Masuk ke Sistem"}</span>
          </button>

          <div className="pt-2 border-t border-beige-dark flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-dark/45">
              <ShieldCheck size={14} className="text-primary" />
              Dilindungi Sesi JWT
            </span>
            <Link
              to="/"
              className="inline-flex items-center gap-1 text-primary font-semibold hover:underline"
            >
              <ArrowLeft size={13} />
              Menu Pelanggan
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}

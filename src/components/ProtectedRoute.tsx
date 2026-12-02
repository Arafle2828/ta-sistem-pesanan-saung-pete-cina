import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { ShieldAlert, LogOut, ArrowRight } from "lucide-react";
import {
  api,
  getDefaultRouteForRole,
  type StaffRole,
  type StaffUser,
} from "../lib/api";

interface ProtectedRouteProps {
  allowedRoles: StaffRole[];
  children: React.ReactNode;
}

const ROLE_LABELS: Record<StaffRole, string> = {
  admin: "Admin / Pemilik",
  cashier: "Kasir",
  kitchen: "Dapur",
};

export default function ProtectedRoute({
  allowedRoles,
  children,
}: ProtectedRouteProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [status, setStatus] = useState<"checking" | "authorized" | "unauthenticated" | "forbidden">(
    () => (api.getToken() ? "checking" : "unauthenticated")
  );
  const [user, setUser] = useState<StaffUser | null>(() => api.getCurrentUser());
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    let active = true;
    const token = api.getToken();

    if (!token) {
      setUser(null);
      setStatus("unauthenticated");
      return;
    }

    setStatus("checking");
    api
      .getMe()
      .then((res) => {
        if (!active) return;
        const verifiedUser = res.user;
        setUser(verifiedUser);
        if (allowedRoles.includes(verifiedUser.role)) {
          setStatus("authorized");
        } else {
          setStatus("forbidden");
        }
      })
      .catch(() => {
        if (!active) return;
        api.logout();
        setUser(null);
        setExpired(true);
        setStatus("unauthenticated");
      });

    return () => {
      active = false;
    };
  }, [location.pathname, allowedRoles.join(",")]);

  useEffect(() => {
    const onExpired = () => {
      setUser(null);
      setExpired(true);
      setStatus("unauthenticated");
    };

    const onAuthChanged = (e: Event) => {
      const nextUser = (e as CustomEvent<StaffUser | null>).detail;
      if (!nextUser || !api.getToken()) {
        setUser(null);
        setStatus("unauthenticated");
      } else {
        setUser(nextUser);
        setStatus(allowedRoles.includes(nextUser.role) ? "authorized" : "forbidden");
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === "spc_token" && !e.newValue) {
        setUser(null);
        setStatus("unauthenticated");
      }
    };

    window.addEventListener("spc-auth-expired", onExpired);
    window.addEventListener("spc-auth-changed", onAuthChanged);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("spc-auth-expired", onExpired);
      window.removeEventListener("spc-auth-changed", onAuthChanged);
      window.removeEventListener("storage", onStorage);
    };
  }, [allowedRoles.join(",")]);

  if (status === "checking") {
    return (
      <div className="min-h-screen bg-beige flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-8 h-8 rounded-full border-3 border-primary/25 border-t-primary animate-spin" />
          <p className="text-sm font-medium text-dark/60">Memverifikasi sesi login...</p>
        </div>
      </div>
    );
  }

  if (status === "unauthenticated") {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname, expired }}
      />
    );
  }

  if (status === "forbidden" && user) {
    const fallbackRoute = getDefaultRouteForRole(user.role);
    return (
      <div className="min-h-screen bg-beige flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white rounded-2xl border border-beige-dark shadow-lg p-6 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-danger/10 border border-danger/20 flex items-center justify-center mx-auto">
            <ShieldAlert size={28} className="text-danger" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-dark font-serif">Akses Ditolak</h1>
            <p className="text-xs text-dark/60 leading-relaxed">
              Akun <strong>{user.name}</strong> ({ROLE_LABELS[user.role] || user.role}) tidak
              memiliki izin untuk mengakses halaman ini.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => navigate(fallbackRoute, { replace: true })}
              className="flex-1 inline-flex items-center justify-center gap-1.5 bg-primary text-white text-xs font-bold py-2.5 px-4 rounded-xl hover:bg-primary-deep transition-colors"
            >
              <span>Ke Halaman Saya</span>
              <ArrowRight size={14} />
            </button>
            <button
              type="button"
              onClick={() => {
                api.logout();
                navigate("/login", { replace: true, state: { from: location.pathname } });
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 border border-beige-dark text-dark/70 text-xs font-semibold py-2.5 px-4 rounded-xl hover:bg-beige transition-colors"
            >
              <LogOut size={14} />
              <span>Ganti Akun</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

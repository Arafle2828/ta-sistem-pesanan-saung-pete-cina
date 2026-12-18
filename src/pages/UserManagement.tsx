import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Users,
  UserPlus,
  Search,
  SlidersHorizontal,
  ShieldCheck,
  CreditCard,
  ChefHat,
  Pencil,
  KeyRound,
  Trash2,
  X,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Mail,
  User as UserIcon,
  Lock,
  Receipt,
  Calendar,
  Info,
} from "lucide-react";
import { api, type ManagedUser, type StaffRole } from "../lib/api";

type RoleFilter = "all" | StaffRole;

interface UserFormState {
  name: string;
  email: string;
  role: StaffRole;
  password: string;
  confirmPassword: string;
}

const EMPTY_FORM: UserFormState = {
  name: "",
  email: "",
  role: "cashier",
  password: "",
  confirmPassword: "",
};

const ROLE_META: Record<
  StaffRole,
  {
    label: string;
    shortDesc: string;
    accessDesc: string;
    badgeClass: string;
    avatarClass: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
  }
> = {
  admin: {
    label: "Admin",
    shortDesc: "Pemilik & pengelola penuh",
    accessDesc: "Panel Admin, Kasir & Dapur",
    badgeClass: "bg-primary/15 text-primary border-primary/20",
    avatarClass: "bg-primary text-white",
    icon: ShieldCheck,
  },
  cashier: {
    label: "Kasir",
    shortDesc: "Pembayaran & pesanan POS",
    accessDesc: "POS Kasir & Monitor Dapur",
    badgeClass: "bg-gold/20 text-wood border-gold/30",
    avatarClass: "bg-wood text-white",
    icon: CreditCard,
  },
  kitchen: {
    label: "Dapur",
    shortDesc: "Monitoring antrean masak",
    accessDesc: "Monitor Pesanan Dapur",
    badgeClass: "bg-success/15 text-success border-success/25",
    avatarClass: "bg-success text-white",
    icon: ChefHat,
  },
};

const ROLE_OPTIONS: StaffRole[] = ["admin", "cashier", "kitchen"];

function getInitials(name: string): string {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "ST"
  );
}

function formatDateId(iso?: string): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function UserManagement() {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [search, setSearch] = useState<string>("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Modal Tambah / Edit
  const [showUserModal, setShowUserModal] = useState<boolean>(false);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [form, setForm] = useState<UserFormState>(EMPTY_FORM);
  const [showCreatePassword, setShowCreatePassword] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [savingUser, setSavingUser] = useState<boolean>(false);

  // Modal Reset Sandi
  const [resetTarget, setResetTarget] = useState<ManagedUser | null>(null);
  const [resetPassword, setResetPassword] = useState<string>("");
  const [resetConfirmPassword, setResetConfirmPassword] = useState<string>("");
  const [showResetPassword, setShowResetPassword] = useState<boolean>(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState<boolean>(false);

  // Modal Hapus
  const [deleteTarget, setDeleteTarget] = useState<ManagedUser | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const currentUser = api.getCurrentUser();

  const showNotice = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadUsers = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setErrorBanner(null);
    try {
      const res = await api.getUsers();
      if (Array.isArray(res.users)) {
        setUsers(res.users);
      }
    } catch (err: any) {
      setErrorBanner(err?.message || "Gagal memuat daftar pengguna dari server.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const roleCounts = useMemo(() => {
    const counts = { total: users.length, admin: 0, cashier: 0, kitchen: 0 };
    for (const u of users) {
      if (u.role === "admin") counts.admin += 1;
      else if (u.role === "cashier") counts.cashier += 1;
      else if (u.role === "kitchen") counts.kitchen += 1;
    }
    return counts;
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const matchRole = roleFilter === "all" || u.role === roleFilter;
      const matchSearch =
        !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
      return matchRole && matchSearch;
    });
  }, [users, search, roleFilter]);

  const isSelfUser = (user: ManagedUser) =>
    Boolean(currentUser?.id && String(currentUser.id) === String(user.id));

  const isLastAdmin = (user: ManagedUser) => user.role === "admin" && roleCounts.admin <= 1;

  const getDeleteDisabledReason = (user: ManagedUser): string | null => {
    if (isSelfUser(user)) return "Tidak dapat menghapus akun yang sedang digunakan";
    if (isLastAdmin(user)) return "Minimal harus ada satu akun Admin aktif";
    return null;
  };

  const openAddModal = () => {
    setEditingUser(null);
    setForm(EMPTY_FORM);
    setShowCreatePassword(false);
    setModalError(null);
    setShowUserModal(true);
  };

  const openEditModal = (user: ManagedUser) => {
    setEditingUser(user);
    setForm({
      name: user.name,
      email: user.email,
      role: user.role,
      password: "",
      confirmPassword: "",
    });
    setModalError(null);
    setShowUserModal(true);
  };

  const openResetModal = (user: ManagedUser) => {
    setResetTarget(user);
    setResetPassword("");
    setResetConfirmPassword("");
    setShowResetPassword(false);
    setResetError(null);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const trimmedName = form.name.trim();
    const trimmedEmail = form.email.trim().toLowerCase();

    if (!trimmedName) {
      setModalError("Nama lengkap wajib diisi.");
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setModalError("Masukkan alamat email yang valid.");
      return;
    }

    if (!editingUser) {
      if (form.password.length < 8 || form.password.length > 16) {
        setModalError("Kata sandi harus terdiri dari 8-16 karakter.");
        return;
      }
      if (form.password !== form.confirmPassword) {
        setModalError("Konfirmasi kata sandi tidak cocok.");
        return;
      }
    }

    setSavingUser(true);
    try {
      if (editingUser) {
        const res = await api.updateUser(editingUser.id, {
          name: trimmedName,
          email: trimmedEmail,
          role: form.role,
        });
        setUsers((prev) => prev.map((u) => (u.id === editingUser.id ? res.user : u)));
        showNotice("success", res.message || "Data pengguna berhasil diperbarui.");
      } else {
        const res = await api.createUser({
          name: trimmedName,
          email: trimmedEmail,
          password: form.password,
          role: form.role,
        });
        setUsers((prev) => [...prev, res.user]);
        showNotice("success", res.message || "Akun pengguna baru berhasil dibuat.");
      }
      setShowUserModal(false);
    } catch (err: any) {
      setModalError(err?.message || "Gagal menyimpan data pengguna.");
    } finally {
      setSavingUser(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);

    if (resetPassword.length < 8 || resetPassword.length > 16) {
      setResetError("Kata sandi baru harus terdiri dari 8-16 karakter.");
      return;
    }
    if (resetPassword !== resetConfirmPassword) {
      setResetError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setSavingPassword(true);
    try {
      const res = await api.resetUserPassword(resetTarget.id, resetPassword);
      setResetTarget(null);
      showNotice("success", res.message || "Kata sandi pengguna berhasil diperbarui.");
    } catch (err: any) {
      setResetError(err?.message || "Gagal memperbarui kata sandi.");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await api.deleteUser(deleteTarget.id);
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      setDeleteTarget(null);
      showNotice("success", res.message || "Akun pengguna berhasil dihapus.");
    } catch (err: any) {
      setDeleteTarget(null);
      showNotice("error", err?.message || "Gagal menghapus akun pengguna.");
    } finally {
      setDeleting(false);
    }
  };

  const editingRoleLockedReason = editingUser
    ? isSelfUser(editingUser)
      ? "Role akun Admin yang sedang Anda gunakan tidak dapat diturunkan."
      : isLastAdmin(editingUser)
        ? "Role tidak dapat diubah karena ini adalah satu-satunya akun Admin aktif."
        : null
    : null;

  return (
    <div className="h-full overflow-y-auto bg-beige px-4 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-dark font-serif">
            Manajemen Pengguna
          </h1>
          <p className="text-dark/50 text-xs sm:text-sm mt-0.5">
            Kelola akun staf Admin, Kasir, dan Dapur beserta hak akses portal sistem
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => loadUsers(true)}
            disabled={refreshing}
            title="Muat ulang daftar pengguna"
            className="inline-flex items-center justify-center gap-1.5 bg-white border border-beige-dark text-dark/60 hover:text-primary hover:border-primary/40 text-xs font-semibold px-3 py-2.5 rounded-xl transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            <span className="hidden sm:inline">Muat Ulang</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 bg-primary text-white text-xs sm:text-sm font-semibold px-4 py-2.5 rounded-xl hover:bg-primary-deep transition-colors shadow-sm shadow-primary/20"
          >
            <UserPlus size={16} />
            Tambah Pengguna
          </button>
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`rounded-2xl px-4 py-3 border flex items-center justify-between gap-3 text-xs font-semibold shadow-sm ${
            toast.type === "success"
              ? "bg-success/10 border-success/25 text-success"
              : "bg-danger/10 border-danger/25 text-danger"
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === "success" ? (
              <CheckCircle2 size={16} className="shrink-0" />
            ) : (
              <AlertCircle size={16} className="shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-60 hover:opacity-100 px-1"
            aria-label="Tutup notifikasi"
          >
            ✕
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {[
          {
            id: "all" as RoleFilter,
            label: "Total Pengguna",
            count: roleCounts.total,
            sub: "Semua akun staf",
            icon: Users,
            iconBox: "bg-dark/8 text-dark",
            countColor: "text-dark",
          },
          {
            id: "admin" as RoleFilter,
            label: "Admin",
            count: roleCounts.admin,
            sub: "Akses penuh sistem",
            icon: ShieldCheck,
            iconBox: "bg-primary/12 text-primary",
            countColor: "text-primary",
          },
          {
            id: "cashier" as RoleFilter,
            label: "Kasir",
            count: roleCounts.cashier,
            sub: "POS & pembayaran",
            icon: CreditCard,
            iconBox: "bg-gold/20 text-wood",
            countColor: "text-wood",
          },
          {
            id: "kitchen" as RoleFilter,
            label: "Dapur",
            count: roleCounts.kitchen,
            sub: "Monitor antrean",
            icon: ChefHat,
            iconBox: "bg-success/15 text-success",
            countColor: "text-success",
          },
        ].map((card) => {
          const isActive = roleFilter === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setRoleFilter(card.id)}
              className={`bg-white rounded-2xl border p-3.5 sm:p-4 text-left transition-all flex items-start justify-between gap-2 ${
                isActive
                  ? "border-primary ring-2 ring-primary/15 shadow-sm"
                  : "border-beige-dark hover:border-primary/40"
              }`}
            >
              <div className="min-w-0">
                <p className="text-[10px] sm:text-xs text-dark/45 font-semibold uppercase tracking-wide truncate">
                  {card.label}
                </p>
                <p className={`text-xl sm:text-2xl font-bold mt-1 ${card.countColor}`}>
                  {card.count}
                </p>
                <p className="text-[11px] text-dark/45 mt-0.5 truncate">{card.sub}</p>
              </div>
              <div
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 ${card.iconBox}`}
              >
                <card.icon size={18} />
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-beige-dark p-3 sm:p-4 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
        <div className="relative flex-1 sm:min-w-56">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-dark/30" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama atau email staf..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-beige-dark bg-beige text-sm text-dark outline-none focus:border-primary focus:bg-white transition-colors"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
          <SlidersHorizontal size={14} className="text-dark/30 mr-1 shrink-0" />
          {(
            [
              { id: "all", label: "Semua", count: roleCounts.total },
              { id: "admin", label: "Admin", count: roleCounts.admin },
              { id: "cashier", label: "Kasir", count: roleCounts.cashier },
              { id: "kitchen", label: "Dapur", count: roleCounts.kitchen },
            ] as { id: RoleFilter; label: string; count: number }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                roleFilter === tab.id
                  ? "bg-primary text-white"
                  : "text-dark/60 hover:text-primary hover:bg-primary/5"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                  roleFilter === tab.id ? "bg-white/20 text-white" : "bg-beige text-dark/50"
                }`}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Error State */}
      {errorBanner && (
        <div className="bg-danger/10 border border-danger/25 text-danger rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs font-medium">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => loadUsers(true)}
            className="bg-danger text-white font-semibold px-3 py-1.5 rounded-lg hover:bg-danger/90 transition-colors"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* User List Container */}
      <div className="bg-white rounded-2xl border border-beige-dark overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-10 text-center text-sm text-dark/45 flex flex-col items-center gap-2.5">
            <div className="w-7 h-7 rounded-full border-3 border-primary/20 border-t-primary animate-spin" />
            <span>Memuat daftar akun pengguna...</span>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-12 text-center text-dark/40">
            <Users size={38} className="mx-auto mb-3 opacity-30" />
            <p className="font-semibold text-sm text-dark/60">Tidak ada pengguna ditemukan</p>
            <p className="text-xs text-dark/45 mt-1">
              {search || roleFilter !== "all"
                ? "Coba ubah kata kunci pencarian atau filter role."
                : "Belum ada akun staf terdaftar. Klik Tambah Pengguna untuk membuat akun baru."}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card View (< md) */}
            <div className="md:hidden divide-y divide-beige-dark/60">
              {filteredUsers.map((user) => {
                const meta = ROLE_META[user.role];
                const RoleIcon = meta.icon;
                const isSelf = isSelfUser(user);
                const deleteDisabledReason = getDeleteDisabledReason(user);

                return (
                  <div key={user.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${meta.avatarClass}`}
                        >
                          {getInitials(user.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="font-bold text-dark text-sm truncate">{user.name}</p>
                            {isSelf && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                                Anda
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-dark/55 truncate">{user.email}</p>
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full border shrink-0 ${meta.badgeClass}`}
                      >
                        <RoleIcon size={12} />
                        {meta.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-dark/55 bg-beige/60 rounded-xl px-3 py-2">
                      <span className="inline-flex items-center gap-1.5">
                        <Receipt size={12} className="text-dark/40" />
                        {user.role === "kitchen" && user.handled_transactions === 0 ? (
                          <span className="text-dark/40">Akses Dapur</span>
                        ) : (
                          <span>
                            <strong className="text-dark">{user.handled_transactions}</strong>{" "}
                            transaksi diproses
                          </span>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px]">
                        <Calendar size={11} className="text-dark/40" />
                        {formatDateId(user.created_at)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(user)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-dark/70 hover:text-primary bg-beige hover:bg-primary/10 py-2 px-3 rounded-xl transition-colors"
                      >
                        <Pencil size={13} />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openResetModal(user)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-wood bg-gold/15 hover:bg-gold/25 py-2 px-3 rounded-xl transition-colors"
                      >
                        <KeyRound size={13} />
                        Reset Sandi
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(user)}
                        disabled={Boolean(deleteDisabledReason)}
                        title={deleteDisabledReason || "Hapus akun pengguna"}
                        aria-label="Hapus akun pengguna"
                        className="w-9 h-9 rounded-xl border border-beige-dark flex items-center justify-center text-dark/45 hover:text-danger hover:border-danger transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:text-dark/45 disabled:hover:border-beige-dark shrink-0"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop & Tablet Table View (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-beige/60 text-left">
                    {["Pengguna", "Role & Hak Akses", "Transaksi Diproses", "Dibuat", "Aksi"].map(
                      (header) => (
                        <th
                          key={header}
                          className={`px-5 py-3 text-xs font-semibold text-dark/45 uppercase tracking-wide whitespace-nowrap ${
                            header === "Aksi" ? "text-right" : ""
                          }`}
                        >
                          {header}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((user) => {
                    const meta = ROLE_META[user.role];
                    const RoleIcon = meta.icon;
                    const isSelf = isSelfUser(user);
                    const deleteDisabledReason = getDeleteDisabledReason(user);

                    return (
                      <tr
                        key={user.id}
                        className="border-t border-beige-dark/50 hover:bg-beige/30 transition-colors"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${meta.avatarClass}`}
                            >
                              {getInitials(user.name)}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-dark truncate">
                                  {user.name}
                                </span>
                                {isSelf && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary shrink-0">
                                    Anda
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-dark/50 truncate">{user.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full border whitespace-nowrap ${meta.badgeClass}`}
                            >
                              <RoleIcon size={12} />
                              {meta.label}
                            </span>
                            <span className="text-[11px] text-dark/45 whitespace-nowrap">
                              {meta.accessDesc}
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {user.role === "kitchen" && user.handled_transactions === 0 ? (
                            <span className="text-xs text-dark/35">—</span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-dark bg-beige px-2.5 py-1 rounded-lg">
                              <Receipt size={12} className="text-primary" />
                              {user.handled_transactions} transaksi
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-dark/55 whitespace-nowrap">
                          {formatDateId(user.created_at)}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(user)}
                              title="Edit data pengguna"
                              className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-beige-dark text-dark/65 hover:text-primary hover:border-primary/40 hover:bg-primary/5 transition-colors"
                            >
                              <Pencil size={13} />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => openResetModal(user)}
                              title="Reset kata sandi"
                              className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-gold/30 text-wood bg-gold/10 hover:bg-gold/20 transition-colors"
                            >
                              <KeyRound size={13} />
                              Sandi
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(user)}
                              disabled={Boolean(deleteDisabledReason)}
                              title={deleteDisabledReason || "Hapus akun pengguna"}
                              aria-label="Hapus akun pengguna"
                              className="w-8 h-8 rounded-lg border border-beige-dark flex items-center justify-center text-dark/45 hover:text-danger hover:border-danger transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:text-dark/45 disabled:hover:border-beige-dark"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Modal Tambah / Edit Pengguna */}
      {showUserModal && (
        <div className="fixed inset-0 bg-dark/40 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleSaveUser}
            className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden shadow-xl"
          >
            <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-beige-dark shrink-0">
              <div>
                <h2 className="font-bold text-dark text-base">
                  {editingUser ? "Edit Data Pengguna" : "Tambah Pengguna Baru"}
                </h2>
                <p className="text-xs text-dark/45 mt-0.5">
                  {editingUser
                    ? "Perbarui identitas atau hak akses akun staf"
                    : "Buat akun baru untuk login portal Admin, Kasir, atau Dapur"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                className="w-8 h-8 rounded-xl border border-beige-dark flex items-center justify-center text-dark/40 hover:text-dark shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            <div className="px-4 sm:px-6 py-4 sm:py-5 space-y-4 overflow-y-auto">
              {modalError && (
                <div className="bg-danger/10 border border-danger/25 text-danger rounded-xl px-3.5 py-2.5 text-xs font-medium flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-dark/70 mb-1.5 block">
                  Nama Lengkap
                </label>
                <div className="relative">
                  <UserIcon
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark/35"
                  />
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Contoh: Siti Rahmawati"
                    className="w-full border border-beige-dark rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-dark bg-beige/60 outline-none focus:border-primary focus:bg-white transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-dark/70 mb-1.5 block">
                  Email Login
                </label>
                <div className="relative">
                  <Mail
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark/35"
                  />
                  <input
                    type="email"
                    required
                    maxLength={100}
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="nama@saungpetecina.com"
                    className="w-full border border-beige-dark rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-dark bg-beige/60 outline-none focus:border-primary focus:bg-white transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-dark/70 mb-1.5 block">
                  Peran & Hak Akses
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {ROLE_OPTIONS.map((roleKey) => {
                    const meta = ROLE_META[roleKey];
                    const RoleIcon = meta.icon;
                    const selected = form.role === roleKey;
                    const locked = Boolean(editingRoleLockedReason && roleKey !== "admin");

                    return (
                      <button
                        key={roleKey}
                        type="button"
                        disabled={locked}
                        onClick={() => setForm({ ...form, role: roleKey })}
                        className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                          selected
                            ? "bg-primary/5 border-primary shadow-xs"
                            : "bg-beige/40 border-beige-dark hover:border-primary/40"
                        } disabled:opacity-45 disabled:cursor-not-allowed`}
                      >
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            selected ? meta.avatarClass : "bg-white text-dark/50 border border-beige-dark"
                          }`}
                        >
                          <RoleIcon size={16} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-dark">{meta.label}</p>
                          <p className="text-[11px] text-dark/50">{meta.accessDesc}</p>
                        </div>
                        <span
                          className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            selected ? "border-primary" : "border-dark/20"
                          }`}
                        >
                          {selected && <span className="w-2 h-2 rounded-full bg-primary" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {editingRoleLockedReason && (
                  <p className="text-[11px] text-wood mt-1.5 flex items-center gap-1">
                    <Info size={12} className="shrink-0" />
                    <span>{editingRoleLockedReason}</span>
                  </p>
                )}
              </div>

              {!editingUser && (
                <div className="space-y-3 pt-1 border-t border-beige-dark">
                  <div>
                    <label className="text-xs font-semibold text-dark/70 mb-1.5 block">
                      Kata Sandi Awal
                    </label>
                    <div className="relative">
                      <Lock
                        size={15}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark/35"
                      />
                      <input
                        type={showCreatePassword ? "text" : "password"}
                        required
                        minLength={8}
                        maxLength={16}
                        value={form.password}
                        onChange={(e) => setForm({ ...form, password: e.target.value })}
                        placeholder="8-16 karakter"
                        className="w-full border border-beige-dark rounded-xl pl-10 pr-10 py-2.5 text-sm text-dark bg-beige/60 outline-none focus:border-primary focus:bg-white transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCreatePassword((prev) => !prev)}
                        aria-label={showCreatePassword ? "Sembunyikan sandi" : "Tampilkan sandi"}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-dark/40 hover:text-dark/70 p-1"
                      >
                        {showCreatePassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-dark/70 mb-1.5 block">
                      Konfirmasi Kata Sandi
                    </label>
                    <div className="relative">
                      <Lock
                        size={15}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark/35"
                      />
                      <input
                        type={showCreatePassword ? "text" : "password"}
                        required
                        minLength={8}
                        maxLength={16}
                        value={form.confirmPassword}
                        onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                        placeholder="Ulangi kata sandi"
                        className="w-full border border-beige-dark rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-dark bg-beige/60 outline-none focus:border-primary focus:bg-white transition-colors"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="px-4 sm:px-6 pb-4 sm:pb-5 pt-2 shrink-0 flex gap-3 border-t border-beige-dark/60">
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                disabled={savingUser}
                className="flex-1 border border-beige-dark text-dark/60 font-semibold py-2.5 rounded-xl text-sm hover:bg-beige transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingUser}
                className="flex-1 bg-primary text-white font-bold py-2.5 rounded-xl text-sm hover:bg-primary-deep transition-colors disabled:opacity-50"
              >
                {savingUser
                  ? "Menyimpan..."
                  : editingUser
                    ? "Simpan Perubahan"
                    : "Buat Akun"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Reset Kata Sandi */}
      {resetTarget && (
        <div className="fixed inset-0 bg-dark/40 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleResetPassword}
            className="bg-white rounded-2xl w-full max-w-md flex flex-col overflow-hidden shadow-xl"
          >
            <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-beige-dark">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-gold/20 text-wood flex items-center justify-center shrink-0">
                  <KeyRound size={17} />
                </div>
                <div className="min-w-0">
                  <h2 className="font-bold text-dark text-base truncate">Reset Kata Sandi</h2>
                  <p className="text-xs text-dark/50 truncate">{resetTarget.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="w-8 h-8 rounded-xl border border-beige-dark flex items-center justify-center text-dark/40 hover:text-dark shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            <div className="px-4 sm:px-6 py-4 sm:py-5 space-y-4">
              <div className="bg-beige/70 border border-beige-dark rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-dark truncate">{resetTarget.name}</p>
                  <p className="text-[11px] text-dark/50">
                    Kata sandi lama akan langsung diganti dengan sandi baru
                  </p>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${ROLE_META[resetTarget.role].badgeClass}`}
                >
                  {ROLE_META[resetTarget.role].label}
                </span>
              </div>

              {resetError && (
                <div className="bg-danger/10 border border-danger/25 text-danger rounded-xl px-3.5 py-2.5 text-xs font-medium flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{resetError}</span>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-dark/70 mb-1.5 block">
                  Kata Sandi Baru
                </label>
                <div className="relative">
                  <Lock
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark/35"
                  />
                  <input
                    type={showResetPassword ? "text" : "password"}
                    required
                    minLength={8}
                    maxLength={16}
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    placeholder="8-16 karakter"
                    className="w-full border border-beige-dark rounded-xl pl-10 pr-10 py-2.5 text-sm text-dark bg-beige/60 outline-none focus:border-primary focus:bg-white transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPassword((prev) => !prev)}
                    aria-label={showResetPassword ? "Sembunyikan sandi" : "Tampilkan sandi"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-dark/40 hover:text-dark/70 p-1"
                  >
                    {showResetPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-dark/70 mb-1.5 block">
                  Konfirmasi Kata Sandi Baru
                </label>
                <div className="relative">
                  <Lock
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-dark/35"
                  />
                  <input
                    type={showResetPassword ? "text" : "password"}
                    required
                    minLength={8}
                    maxLength={16}
                    value={resetConfirmPassword}
                    onChange={(e) => setResetConfirmPassword(e.target.value)}
                    placeholder="Ulangi kata sandi baru"
                    className="w-full border border-beige-dark rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-dark bg-beige/60 outline-none focus:border-primary focus:bg-white transition-colors"
                  />
                </div>
              </div>
            </div>

            <div className="px-4 sm:px-6 pb-4 sm:pb-5 pt-2 flex gap-3 border-t border-beige-dark/60">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                disabled={savingPassword}
                className="flex-1 border border-beige-dark text-dark/60 font-semibold py-2.5 rounded-xl text-sm hover:bg-beige transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingPassword}
                className="flex-1 bg-wood text-white font-bold py-2.5 rounded-xl text-sm hover:bg-wood/90 transition-colors disabled:opacity-50"
              >
                {savingPassword ? "Memperbarui..." : "Perbarui Sandi"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-dark/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-xl p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-danger/10 flex items-center justify-center mx-auto">
              <Trash2 size={24} className="text-danger" />
            </div>
            <div>
              <h2 className="font-bold text-dark text-lg">Hapus Akun Pengguna?</h2>
              <p className="text-dark/55 text-sm mt-1.5 leading-relaxed">
                Akun <strong className="text-dark">{deleteTarget.name}</strong> (
                {deleteTarget.email}) akan dihapus permanen dan tidak lagi dapat masuk ke sistem.
              </p>
            </div>

            {deleteTarget.handled_transactions > 0 && (
              <div className="bg-gold/15 border border-gold/30 text-wood rounded-xl px-3.5 py-2.5 text-xs text-left flex items-start gap-2">
                <Info size={15} className="shrink-0 mt-0.5" />
                <span>
                  Akun ini tercatat memproses{" "}
                  <strong>{deleteTarget.handled_transactions} transaksi pembayaran</strong>. Riwayat
                  transaksi pada laporan penjualan tetap aman dan tidak akan terhapus.
                </span>
              </div>
            )}

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="flex-1 border border-beige-dark text-dark/60 font-semibold py-2.5 rounded-xl text-sm hover:bg-beige transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="flex-1 bg-danger text-white font-bold py-2.5 rounded-xl text-sm hover:bg-danger/90 transition-colors disabled:opacity-50"
              >
                {deleting ? "Menghapus..." : "Ya, Hapus"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

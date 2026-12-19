import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Download,
  Printer,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Receipt,
  Plus,
  Pencil,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  Wallet,
  Calendar,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import {
  api,
  formatRp,
  type ExpenseItem,
  type ReportTransaction,
} from "../lib/api";

type DateFilterKey = "Hari ini" | "Minggu ini" | "Bulan ini" | "Custom";
const DATE_FILTERS: DateFilterKey[] = ["Hari ini", "Minggu ini", "Bulan ini", "Custom"];

const EXPENSE_CATEGORIES = [
  "Bahan Baku",
  "Operasional",
  "Gas & Dapur",
  "Listrik & Air",
  "Gaji & Lainnya",
];

function toLocalIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getDateOffset(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return toLocalIsoDate(d);
}

function getMonthStartIso(): string {
  const d = new Date();
  d.setDate(1);
  return toLocalIsoDate(d);
}

function formatShortDateId(isoDate?: string | null): string {
  if (!isoDate) return "-";
  const clean = isoDate.slice(0, 10);
  const [y, m, d] = clean.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatTimeId(iso?: string | null): string {
  if (!iso) return "-";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "-";
  return dt.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatPaymentLabel(method?: string): string {
  const m = String(method || "").toLowerCase();
  if (m === "cash") return "Tunai";
  if (m === "debit") return "Debit";
  if (m === "qris") return "QRIS";
  return method || "-";
}

const CustomTooltip = ({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
}) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white rounded-xl border border-beige-dark shadow-lg p-3 text-sm">
      <p className="font-semibold text-dark mb-2 text-xs">{label}</p>
      {payload.map((p, i) => (
        <p key={i} className="font-bold" style={{ color: p.color }}>
          {p.name === "revenue"
            ? "Pendapatan: "
            : p.name === "expenses"
            ? "Pengeluaran: "
            : "Transaksi: "}
          {p.name === "transactions" ? p.value : formatRp(p.value)}
        </p>
      ))}
    </div>
  );
};

interface ExpenseFormState {
  description: string;
  amount: string;
  category: string;
  expense_date: string;
}

export default function SalesReport() {
  const [activeFilter, setActiveFilter] = useState<DateFilterKey>("Minggu ini");
  const [dateFrom, setDateFrom] = useState<string>(() => getDateOffset(6));
  const [dateTo, setDateTo] = useState<string>(() => toLocalIsoDate(new Date()));

  const [transactions, setTransactions] = useState<ReportTransaction[]>([]);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [chartData, setChartData] = useState<
    Array<{ period: string; date: string; revenue: number; transactions: number; expenses: number }>
  >([]);
  const [topMenus, setTopMenus] = useState<Array<{ name: string; sold: number; revenue: number }>>(
    []
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Modal Pengeluaran
  const [expenseModalOpen, setExpenseModalOpen] = useState<boolean>(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);
  const [expenseForm, setExpenseForm] = useState<ExpenseFormState>({
    description: "",
    amount: "",
    category: "Bahan Baku",
    expense_date: toLocalIsoDate(new Date()),
  });
  const [expenseError, setExpenseError] = useState<string | null>(null);
  const [savingExpense, setSavingExpense] = useState<boolean>(false);
  const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(null);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const { startDate, endDate, periodSubtitle } = useMemo(() => {
    const today = toLocalIsoDate(new Date());
    if (activeFilter === "Hari ini") {
      return {
        startDate: today,
        endDate: today,
        periodSubtitle: `Hari ini (${formatShortDateId(today)})`,
      };
    }
    if (activeFilter === "Minggu ini") {
      const start = getDateOffset(6);
      return {
        startDate: start,
        endDate: today,
        periodSubtitle: `7 Hari Terakhir (${formatShortDateId(start)} – ${formatShortDateId(today)})`,
      };
    }
    if (activeFilter === "Bulan ini") {
      const start = getMonthStartIso();
      return {
        startDate: start,
        endDate: today,
        periodSubtitle: `Bulan ini (${formatShortDateId(start)} – ${formatShortDateId(today)})`,
      };
    }
    const from = dateFrom <= dateTo ? dateFrom : dateTo;
    const to = dateFrom <= dateTo ? dateTo : dateFrom;
    return {
      startDate: from,
      endDate: to,
      periodSubtitle: `Custom (${formatShortDateId(from)} – ${formatShortDateId(to)})`,
    };
  }, [activeFilter, dateFrom, dateTo]);

  const loadReportData = useCallback(async () => {
    setLoading(true);
    try {
      const [chartRes, bestRes, txRes, expRes] = await Promise.all([
        api.getSalesChart(7, startDate, endDate).catch(() => ({ success: false, chartData: [] })),
        api.getBestSellers(6, startDate, endDate).catch(() => ({ success: false, bestSellers: [] })),
        api.getTransactions(startDate, endDate).catch(() => ({ success: false, transactions: [] })),
        api.getExpenses(startDate, endDate).catch(() => ({
          success: false,
          expenses: [],
          total_expenses: 0,
        })),
      ]);

      const rawChart = Array.isArray(chartRes.chartData) ? chartRes.chartData : [];
      const showShortDate = rawChart.length > 7;
      setChartData(
        rawChart.map((d: any) => {
          const dtStr = String(d.date || "");
          const shortLabel =
            showShortDate && dtStr.length === 10
              ? `${dtStr.slice(8, 10)}/${dtStr.slice(5, 7)}`
              : d.day_name || dtStr;
          return {
            period: shortLabel,
            date: dtStr,
            revenue: Number(d.revenue || 0),
            transactions: Number(d.transactions || 0),
            expenses: Number(d.expenses || 0),
          };
        })
      );

      setTopMenus(
        Array.isArray(bestRes.bestSellers)
          ? bestRes.bestSellers.map((b: any) => ({
              name: b.name,
              sold: Number(b.sold || 0),
              revenue: Number(b.revenue || 0),
            }))
          : []
      );

      setTransactions(Array.isArray(txRes.transactions) ? txRes.transactions : []);
      setExpenses(Array.isArray(expRes.expenses) ? expRes.expenses : []);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    loadReportData();
  }, [loadReportData]);

  const totalRevenue = useMemo(
    () =>
      transactions.reduce(
        (sum, tx) =>
          sum +
          Number(
            tx.total_amount ??
              Math.max(0, Number(tx.amount_paid || 0) - Number(tx.change_amount || 0))
          ),
        0
      ),
    [transactions]
  );

  const totalExpenses = useMemo(
    () => expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0),
    [expenses]
  );

  const totalTx = transactions.length;
  const netIncome = totalRevenue - totalExpenses;

  const openAddExpense = () => {
    setEditingExpense(null);
    setExpenseForm({
      description: "",
      amount: "",
      category: "Bahan Baku",
      expense_date: endDate || toLocalIsoDate(new Date()),
    });
    setExpenseError(null);
    setExpenseModalOpen(true);
  };

  const openEditExpense = (item: ExpenseItem) => {
    setEditingExpense(item);
    setExpenseForm({
      description: item.description,
      amount: String(Math.round(Number(item.amount || 0))),
      category: item.category || "Operasional",
      expense_date: item.expense_date ? item.expense_date.slice(0, 10) : toLocalIsoDate(new Date()),
    });
    setExpenseError(null);
    setExpenseModalOpen(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpenseError(null);

    const desc = expenseForm.description.trim();
    const numericAmount = Number(expenseForm.amount);

    if (!desc) {
      setExpenseError("Deskripsi pengeluaran wajib diisi.");
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setExpenseError("Nominal pengeluaran harus lebih besar dari Rp 0.");
      return;
    }

    setSavingExpense(true);
    try {
      if (editingExpense) {
        const res = await api.updateExpense(editingExpense.id, {
          description: desc,
          amount: numericAmount,
          category: expenseForm.category,
          expense_date: expenseForm.expense_date,
        });
        showToast("success", res.message || "Pengeluaran berhasil diperbarui.");
      } else {
        const res = await api.createExpense({
          description: desc,
          amount: numericAmount,
          category: expenseForm.category,
          expense_date: expenseForm.expense_date,
        });
        showToast("success", res.message || "Pengeluaran operasional berhasil dicatat.");
      }
      setExpenseModalOpen(false);
      await loadReportData();
    } catch (err: any) {
      setExpenseError(err?.message || "Gagal menyimpan data pengeluaran.");
    } finally {
      setSavingExpense(false);
    }
  };

  const handleDeleteExpense = async (item: ExpenseItem) => {
    setDeletingExpenseId(item.id);
    try {
      const res = await api.deleteExpense(item.id);
      showToast("success", res.message || "Data pengeluaran dihapus.");
      await loadReportData();
    } catch (err: any) {
      showToast("error", err?.message || "Gagal menghapus data pengeluaran.");
    } finally {
      setDeletingExpenseId(null);
    }
  };

  const handleExportCsv = () => {
    const escapeCsv = (val: unknown) => {
      const str = String(val ?? "");
      return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };

    const lines: string[] = [
      "LAPORAN PENJUALAN & PENGELUARAN - SAUNG PETE CINA",
      `Periode,${escapeCsv(`${startDate} s.d. ${endDate}`)}`,
      `Total Transaksi Lunas,${totalTx}`,
      `Total Pendapatan (Bruto),${totalRevenue}`,
      `Total Pengeluaran Operasional,${totalExpenses}`,
      `Laba Bersih (Netto),${netIncome}`,
      "",
      "DETAIL TRANSAKSI LUNAS",
      "No Pesanan,Tanggal Bayar,Pelanggan,Meja,Tipe,Metode Bayar,Kasir,Total Tagihan",
      ...transactions.map((tx) => {
        const amount = Number(
          tx.total_amount ?? Math.max(0, Number(tx.amount_paid || 0) - Number(tx.change_amount || 0))
        );
        return [
          tx.order_number,
          formatTimeId(tx.paid_at || tx.created_at),
          tx.customer_name || "Pelanggan",
          tx.table_number ? `Meja ${tx.table_number}` : "Walk-In",
          tx.order_type === "takeaway" ? "Bawa Pulang" : "Makan di Tempat",
          formatPaymentLabel(tx.payment_method),
          tx.cashier_name || "-",
          amount,
        ]
          .map(escapeCsv)
          .join(",");
      }),
      "",
      "DETAIL PENGELUARAN OPERASIONAL",
      "Tanggal,Kategori,Deskripsi,Nominal",
      ...expenses.map((ex) =>
        [ex.expense_date, ex.category, ex.description, Number(ex.amount || 0)]
          .map(escapeCsv)
          .join(",")
      ),
    ];

    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `laporan-penjualan-${startDate}-sd-${endDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("success", "Laporan CSV berhasil diunduh.");
  };

  return (
    <div className="h-full overflow-y-auto bg-beige px-4 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-dark font-serif">Laporan Penjualan</h1>
          <p className="text-dark/50 text-xs sm:text-sm mt-0.5">
            Analisis pendapatan, pengeluaran operasional, dan laba bersih · {periodSubtitle}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto shrink-0 print:hidden">
          <button
            type="button"
            onClick={openAddExpense}
            className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 bg-wood text-white text-xs sm:text-sm font-semibold px-3.5 sm:px-4 py-2 rounded-xl hover:bg-wood/90 transition-colors"
          >
            <Plus size={15} />
            Catat Pengeluaran
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 border border-beige-dark bg-white text-dark/70 text-xs sm:text-sm font-medium px-3.5 sm:px-4 py-2 rounded-xl hover:bg-beige transition-colors"
          >
            <Printer size={15} />
            Cetak / PDF
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 bg-primary text-white text-xs sm:text-sm font-semibold px-3.5 sm:px-4 py-2 rounded-xl hover:bg-primary-deep transition-colors"
          >
            <Download size={15} />
            Export CSV
          </button>
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2 border ${
            toast.type === "success"
              ? "bg-success/10 text-success border-success/25"
              : "bg-danger/10 text-danger border-danger/25"
          }`}
        >
          <span className="flex items-center gap-2">
            {toast.type === "success" ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            {toast.text}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-60 hover:opacity-100"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Date Filter */}
      <div className="bg-white rounded-2xl border border-beige-dark p-3 sm:p-4 print:hidden">
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
          <div className="grid grid-cols-2 sm:flex bg-beige rounded-xl p-1 gap-1">
            {DATE_FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setActiveFilter(f)}
                className={`px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all text-center ${
                  activeFilter === f
                    ? "bg-primary text-white shadow-sm"
                    : "text-dark/60 hover:text-dark"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
          {activeFilter === "Custom" && (
            <div className="flex flex-col xs:flex-row sm:flex-row items-stretch sm:items-center gap-2 sm:ml-auto">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="flex-1 border border-beige-dark rounded-xl px-3 py-1.5 text-xs sm:text-sm text-dark bg-beige outline-none focus:border-primary transition-colors"
              />
              <span className="text-dark/40 text-xs sm:text-sm text-center">–</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="flex-1 border border-beige-dark rounded-xl px-3 py-1.5 text-xs sm:text-sm text-dark bg-beige outline-none focus:border-primary transition-colors"
              />
            </div>
          )}
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {[
          {
            label: "Total Transaksi",
            value: loading ? "..." : `${totalTx}`,
            sub: "transaksi lunas",
            icon: Receipt,
            color: "bg-primary",
            iconColor: "text-white",
          },
          {
            label: "Total Pendapatan",
            value: loading ? "..." : formatRp(totalRevenue),
            sub: "bruto",
            icon: TrendingUp,
            color: "bg-success",
            iconColor: "text-white",
          },
          {
            label: "Total Pengeluaran",
            value: loading ? "..." : formatRp(totalExpenses),
            sub: `${expenses.length} catatan operasional`,
            icon: TrendingDown,
            color: "bg-danger",
            iconColor: "text-white",
          },
          {
            label: "Laba Bersih",
            value: loading ? "..." : formatRp(netIncome),
            sub: "netto",
            icon: DollarSign,
            color: "bg-gold",
            iconColor: "text-white",
          },
        ].map((card, i) => (
          <div key={i} className="bg-white rounded-2xl p-3.5 sm:p-5 border border-beige-dark shadow-sm">
            <div className="flex items-start justify-between mb-2.5 sm:mb-3">
              <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl ${card.color} flex items-center justify-center`}>
                <card.icon size={16} className={card.iconColor} />
              </div>
            </div>
            <p className="text-base sm:text-lg font-bold text-dark leading-tight break-words">{card.value}</p>
            <p className="text-[11px] sm:text-xs text-dark/50 mt-0.5 leading-snug">{card.label}</p>
            <p className="text-[10px] text-dark/30 mt-0.5">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-beige-dark p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4 sm:mb-5">
            <div>
              <h2 className="font-bold text-dark text-sm sm:text-base">Tren Pendapatan & Pengeluaran</h2>
              <p className="text-xs text-dark/40 mt-0.5">{periodSubtitle}</p>
            </div>
          </div>
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={chartData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EDE8DC" />
              <XAxis
                dataKey="period"
                tick={{ fontSize: 9, fill: "#252525", opacity: 0.4 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 9, fill: "#252525", opacity: 0.4 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v: number) => (v >= 1000000 ? `${v / 1000000}jt` : `${v / 1000}rb`)}
              />
              <Tooltip content={<CustomTooltip />} />
              <Legend
                formatter={(value: string) =>
                  value === "revenue" ? "Pendapatan" : "Pengeluaran"
                }
                wrapperStyle={{ fontSize: 11 }}
              />
              <Line
                type="monotone"
                dataKey="revenue"
                stroke="#2F5D50"
                strokeWidth={2.5}
                dot={chartData.length <= 7}
                activeDot={{ r: 5 }}
              />
              <Line
                type="monotone"
                dataKey="expenses"
                stroke="#C94C4C"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={chartData.length <= 7}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-2xl border border-beige-dark p-4 sm:p-5">
          <div className="mb-4 sm:mb-5">
            <h2 className="font-bold text-dark text-sm sm:text-base">Menu Terlaris</h2>
            <p className="text-xs text-dark/40 mt-0.5">Berdasarkan jumlah terjual pada periode ini</p>
          </div>
          {topMenus.length === 0 ? (
            <div className="py-10 text-center text-xs text-dark/40">
              Belum ada data penjualan menu pada periode ini
            </div>
          ) : (
            <div className="space-y-3">
              {topMenus.map((item, i) => (
                <div key={i}>
                  <div className="flex items-center justify-between mb-1 gap-2">
                    <span className="text-xs font-medium text-dark/80 flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                          i === 0
                            ? "bg-gold text-white"
                            : i === 1
                            ? "bg-soft-green text-white"
                            : i === 2
                            ? "bg-wood text-white"
                            : "bg-beige-dark text-dark/40"
                        }`}
                      >
                        {i + 1}
                      </span>
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="text-xs font-bold text-dark shrink-0">{item.sold}</span>
                  </div>
                  <div className="h-1.5 bg-beige-dark rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{
                        width: `${Math.min(100, (item.sold / Math.max(1, topMenus[0]?.sold || 1)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Pengeluaran Operasional Table */}
      <div className="bg-white rounded-2xl border border-beige-dark overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 flex flex-wrap items-center justify-between gap-2 border-b border-beige-dark">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-danger/10 flex items-center justify-center shrink-0">
              <Wallet size={15} className="text-danger" />
            </div>
            <div>
              <h2 className="font-bold text-dark text-sm sm:text-base">Pengeluaran Operasional</h2>
              <p className="text-xs text-dark/40 mt-0.5">
                {expenses.length} catatan · Total {formatRp(totalExpenses)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openAddExpense}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-wood bg-wood/10 hover:bg-wood/15 px-3 py-1.5 rounded-xl transition-colors print:hidden"
          >
            <Plus size={13} />
            Tambah Pengeluaran
          </button>
        </div>

        {expenses.length === 0 ? (
          <div className="p-8 text-center text-xs text-dark/45">
            Belum ada catatan pengeluaran operasional pada periode ini. Klik{" "}
            <strong className="text-dark/70">Tambah Pengeluaran</strong> untuk mencatat belanja bahan baku atau biaya operasional.
          </div>
        ) : (
          <>
            {/* Mobile Expense Cards */}
            <div className="md:hidden divide-y divide-beige-dark/60">
              {expenses.map((ex) => (
                <div key={ex.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-dark text-sm">{ex.description}</p>
                      <p className="text-[11px] text-dark/50 flex items-center gap-1.5 mt-0.5">
                        <Calendar size={11} />
                        {formatShortDateId(ex.expense_date)}
                      </p>
                    </div>
                    <span className="text-[11px] bg-beige text-dark/70 font-medium px-2 py-0.5 rounded-md shrink-0">
                      {ex.category}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1.5 border-t border-beige-dark/40">
                    <span className="font-bold text-danger text-sm">
                      -{formatRp(ex.amount)}
                    </span>
                    <div className="flex items-center gap-1.5 print:hidden">
                      <button
                        type="button"
                        onClick={() => openEditExpense(ex)}
                        className="p-1.5 rounded-lg border border-beige-dark text-dark/60 hover:text-primary"
                        title="Edit pengeluaran"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={deletingExpenseId === ex.id}
                        onClick={() => handleDeleteExpense(ex)}
                        className="p-1.5 rounded-lg border border-beige-dark text-dark/60 hover:text-danger disabled:opacity-40"
                        title="Hapus pengeluaran"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Expense Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-beige/60 text-left">
                    {["Tanggal", "Kategori", "Deskripsi", "Nominal", ""].map((h) => (
                      <th
                        key={h}
                        className="px-5 py-3 text-xs font-semibold text-dark/40 uppercase tracking-wide whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((ex) => (
                    <tr
                      key={ex.id}
                      className="border-t border-beige-dark/50 hover:bg-beige/30 transition-colors"
                    >
                      <td className="px-5 py-3 text-dark/60 whitespace-nowrap">
                        {formatShortDateId(ex.expense_date)}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        <span className="text-xs bg-beige text-dark/70 font-medium px-2.5 py-1 rounded-lg">
                          {ex.category}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-medium text-dark">{ex.description}</td>
                      <td className="px-5 py-3 font-bold text-danger whitespace-nowrap">
                        -{formatRp(ex.amount)}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap text-right print:hidden">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditExpense(ex)}
                            className="p-1.5 rounded-lg border border-beige-dark text-dark/60 hover:text-primary hover:border-primary/40 transition-colors"
                            title="Edit pengeluaran"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={deletingExpenseId === ex.id}
                            onClick={() => handleDeleteExpense(ex)}
                            className="p-1.5 rounded-lg border border-beige-dark text-dark/60 hover:text-danger hover:border-danger/40 transition-colors disabled:opacity-40"
                            title="Hapus pengeluaran"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Transaction Table */}
      <div className="bg-white rounded-2xl border border-beige-dark overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 flex items-center justify-between border-b border-beige-dark">
          <div>
            <h2 className="font-bold text-dark text-sm sm:text-base">Detail Transaksi Lunas</h2>
            <p className="text-xs text-dark/40 mt-0.5">
              {transactions.length} transaksi lunas pada periode terpilih
            </p>
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-beige-dark/60">
          {transactions.length === 0 ? (
            <div className="p-8 text-center text-xs text-dark/40">
              Belum ada transaksi lunas pada periode ini
            </div>
          ) : (
            transactions.map((tx) => {
              const amount = Number(
                tx.total_amount ??
                  Math.max(0, Number(tx.amount_paid || 0) - Number(tx.change_amount || 0))
              );
              return (
                <div key={tx.order_number} className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold text-dark text-sm truncate">
                        {tx.order_number}
                      </span>
                      <span className="text-xs font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-md shrink-0">
                        {tx.table_number ? `Meja ${tx.table_number}` : "Walk-In"}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full shrink-0 bg-success/15 text-success">
                      Lunas
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-dark/60">
                    <span>{formatTimeId(tx.paid_at || tx.created_at)}</span>
                    <span className="bg-beige text-dark/70 font-medium px-2 py-0.5 rounded-md">
                      {formatPaymentLabel(tx.payment_method)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-beige-dark/40">
                    <span className="text-xs text-dark/50">
                      {tx.customer_name || "Pelanggan"}
                    </span>
                    <span className="font-bold text-dark text-sm">{formatRp(amount)}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop & Tablet Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-beige/60 text-left">
                {["ID Pesanan", "Pelanggan", "Meja", "Waktu Bayar", "Pembayaran", "Kasir", "Total"].map(
                  (h) => (
                    <th
                      key={h}
                      className="px-5 py-3 text-xs font-semibold text-dark/40 uppercase tracking-wide whitespace-nowrap"
                    >
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody>
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-xs text-dark/40">
                    Belum ada transaksi lunas pada periode ini
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => {
                  const amount = Number(
                    tx.total_amount ??
                      Math.max(0, Number(tx.amount_paid || 0) - Number(tx.change_amount || 0))
                  );
                  return (
                    <tr
                      key={tx.order_number}
                      className="border-t border-beige-dark/50 hover:bg-beige/30 transition-colors"
                    >
                      <td className="px-5 py-3.5 font-semibold text-dark whitespace-nowrap">
                        {tx.order_number}
                      </td>
                      <td className="px-5 py-3.5 text-dark/75 whitespace-nowrap">
                        {tx.customer_name || "Pelanggan"}
                      </td>
                      <td className="px-5 py-3.5 text-dark/70 whitespace-nowrap">
                        {tx.table_number ? `Meja ${tx.table_number}` : "Walk-In"}
                      </td>
                      <td className="px-5 py-3.5 text-dark/50 whitespace-nowrap">
                        {formatTimeId(tx.paid_at || tx.created_at)}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="text-xs bg-beige text-dark/70 font-medium px-2 py-1 rounded-lg">
                          {formatPaymentLabel(tx.payment_method)}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-dark/60 whitespace-nowrap">
                        {tx.cashier_name || "Otomatis / QRIS"}
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-dark whitespace-nowrap">
                        {formatRp(amount)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 sm:px-5 py-3.5 border-t border-beige-dark bg-beige/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1.5">
          <span className="text-xs text-dark/40">
            Menampilkan {transactions.length} transaksi lunas ({periodSubtitle})
          </span>
          <span className="text-sm font-bold text-dark">
            Grand Total: {formatRp(totalRevenue)}
          </span>
        </div>
      </div>

      {/* Modal Tambah / Edit Pengeluaran */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-dark/50 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white rounded-2xl border border-beige-dark shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-beige-dark flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-dark">
                  {editingExpense ? "Edit Pengeluaran Operasional" : "Catat Pengeluaran Operasional"}
                </h3>
                <p className="text-xs text-dark/50 mt-0.5">
                  Otomatis diperhitungkan dalam total pengeluaran & laba bersih
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="w-8 h-8 rounded-xl border border-beige-dark flex items-center justify-center text-dark/50 hover:text-dark"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="p-5 space-y-4">
              {expenseError && (
                <div className="rounded-xl bg-danger/10 border border-danger/25 px-3.5 py-2.5 text-xs font-semibold text-danger flex items-center gap-2">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>{expenseError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                  Deskripsi Pengeluaran
                </label>
                <input
                  type="text"
                  required
                  value={expenseForm.description}
                  onChange={(e) =>
                    setExpenseForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                  placeholder="Contoh: Belanja ayam segar & bumbu dapur"
                  className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                    Kategori
                  </label>
                  <select
                    value={expenseForm.category}
                    onChange={(e) =>
                      setExpenseForm((prev) => ({ ...prev, category: e.target.value }))
                    }
                    className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white"
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                    Tanggal Pengeluaran
                  </label>
                  <input
                    type="date"
                    required
                    value={expenseForm.expense_date}
                    onChange={(e) =>
                      setExpenseForm((prev) => ({ ...prev, expense_date: e.target.value }))
                    }
                    className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-dark/70 mb-1.5">
                  Nominal Pengeluaran (Rp)
                </label>
                <input
                  type="number"
                  required
                  min={100}
                  step={500}
                  value={expenseForm.amount}
                  onChange={(e) => setExpenseForm((prev) => ({ ...prev, amount: e.target.value }))}
                  placeholder="150000"
                  className="w-full rounded-xl border border-beige-dark bg-beige/60 px-3.5 py-2.5 text-sm font-semibold text-dark outline-none focus:border-primary focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-beige-dark">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-beige-dark text-xs font-semibold text-dark/65 hover:bg-beige"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingExpense}
                  className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-deep disabled:opacity-50"
                >
                  {savingExpense
                    ? "Menyimpan..."
                    : editingExpense
                    ? "Simpan Perubahan"
                    : "Simpan Pengeluaran"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

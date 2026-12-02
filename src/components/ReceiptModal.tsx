import { useEffect, useState } from "react";
import { X, Printer, CheckCircle2, Clock } from "lucide-react";
import { api, formatRp, getCachedSettings, type ReceiptData } from "../lib/api";

interface ReceiptModalProps {
  orderId: string | null;
  onClose: () => void;
}

export default function ReceiptModal({ orderId, onClose }: ReceiptModalProps) {
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cachedSettings = getCachedSettings();

  useEffect(() => {
    if (!orderId) return;
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getReceipt(orderId)
      .then((res) => {
        if (active && res.receipt) {
          setReceipt(res.receipt);
        }
      })
      .catch((err) => {
        if (active) setError(err?.message || "Gagal memuat struk pembayaran.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId]);

  if (!orderId) return null;

  const restName = receipt?.restaurant?.name || cachedSettings.restaurant_name || "Saung Pete Cina";
  const restAddress = receipt?.restaurant?.address || cachedSettings.address;
  const restPhone = receipt?.restaurant?.phone || cachedSettings.phone;
  const restFooter = receipt?.restaurant?.receipt_footer || cachedSettings.receipt_footer;

  const formatDateTime = (iso?: string | null) => {
    if (!iso) return "-";
    try {
      return new Date(iso).toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  const methodLabel = (m?: string) => {
    const low = String(m || "").toLowerCase();
    if (low === "cash") return "Tunai (Cash)";
    if (low === "debit") return "Kartu Debit / EDC";
    return "QRIS";
  };

  const handlePrint = () => {
    const prevTitle = document.title;
    document.title = receipt?.order_number
      ? `Struk ${receipt.order_number} - ${restName}`
      : `Struk Pembayaran - ${restName}`;
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 300);
  };

  return (
    <div className="fixed inset-0 z-50 bg-dark/60 backdrop-blur-xs flex items-center justify-center p-4 receipt-print-overlay">
      <div className="bg-white rounded-2xl border border-beige-dark shadow-2xl w-full max-w-md max-h-[92vh] flex flex-col overflow-hidden receipt-print-container">
        {/* Modal Header (hidden on print) */}
        <div className="px-4 py-3 border-b border-beige-dark flex items-center justify-between bg-beige/60 no-print">
          <h3 className="font-bold text-dark text-sm">Struk Pembayaran</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              disabled={loading || !receipt}
              className="inline-flex items-center gap-1.5 bg-primary text-white text-xs font-bold px-3 py-1.5 rounded-xl hover:bg-primary-deep transition-colors disabled:opacity-50"
            >
              <Printer size={13} />
              Cetak Struk
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl border border-beige-dark bg-white flex items-center justify-center text-dark/60 hover:text-dark"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Receipt Body */}
        <div className="flex-1 overflow-y-auto p-5 bg-beige/30 receipt-print-scroll">
          {loading ? (
            <div className="py-12 text-center text-sm text-dark/50">Memuat data struk...</div>
          ) : error ? (
            <div className="py-10 text-center text-sm text-danger">{error}</div>
          ) : receipt ? (
            <div className="bg-white border border-dashed border-dark/25 rounded-xl p-5 font-mono text-xs text-dark shadow-sm receipt-paper mx-auto max-w-[340px]">
              {/* Restaurant Header */}
              <div className="text-center border-b border-dashed border-dark/25 pb-3 mb-3">
                <p className="text-base font-extrabold tracking-tight uppercase">{restName}</p>
                {restAddress && <p className="text-[11px] text-dark/70 mt-0.5">{restAddress}</p>}
                {restPhone && <p className="text-[11px] text-dark/70">Telp: {restPhone}</p>}
              </div>

              {/* Order Meta */}
              <div className="space-y-1 border-b border-dashed border-dark/25 pb-3 mb-3 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-dark/60">No. Pesanan</span>
                  <span className="font-bold">{receipt.order_number}</span>
                </div>
                {receipt.payment_code && (
                  <div className="flex justify-between">
                    <span className="text-dark/60">Kode Tagihan</span>
                    <span className="font-semibold">{receipt.payment_code}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-dark/60">Tanggal</span>
                  <span>{formatDateTime(receipt.paid_at || receipt.created_at)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark/60">Pelanggan</span>
                  <span className="truncate max-w-[170px]">
                    {receipt.customer_name || "Pelanggan"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark/60">Tipe / Meja</span>
                  <span>
                    {receipt.order_type === "takeaway"
                      ? "Bawa Pulang"
                      : `Meja ${receipt.table_number || "-"}`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark/60">Kasir</span>
                  <span>{receipt.cashier_name || "Kasir Saung"}</span>
                </div>
              </div>

              {/* Items */}
              <div className="space-y-2 border-b border-dashed border-dark/25 pb-3 mb-3">
                {receipt.items.map((item, idx) => (
                  <div key={idx} className="space-y-0.5">
                    <div className="flex justify-between gap-2 font-semibold">
                      <span className="flex-1">{item.name}</span>
                      <span className="shrink-0">{formatRp(item.subtotal)}</span>
                    </div>
                    <div className="text-[10px] text-dark/60">
                      {item.quantity} × {formatRp(item.unit_price)}
                    </div>
                  </div>
                ))}
              </div>

              {/* Totals */}
              <div className="space-y-1 border-b border-dashed border-dark/25 pb-3 mb-3 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-dark/60">Subtotal</span>
                  <span>{formatRp(receipt.subtotal_amount)}</span>
                </div>
                {receipt.service_amount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-dark/60">Biaya Layanan</span>
                    <span>{formatRp(receipt.service_amount)}</span>
                  </div>
                )}
                {receipt.tax_amount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-dark/60">Pajak PB1/PPN</span>
                    <span>{formatRp(receipt.tax_amount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-extrabold pt-1 border-t border-dark/15">
                  <span>TOTAL</span>
                  <span>{formatRp(receipt.total_amount)}</span>
                </div>
              </div>

              {/* Payment Info */}
              <div className="space-y-1 border-b border-dashed border-dark/25 pb-3 mb-3 text-[11px]">
                <div className="flex justify-between items-center">
                  <span className="text-dark/60">Status Bayar</span>
                  <span
                    className={`inline-flex items-center gap-1 font-bold ${
                      receipt.payment_status === "paid" ? "text-success" : "text-wood"
                    }`}
                  >
                    {receipt.payment_status === "paid" ? (
                      <>
                        <CheckCircle2 size={11} /> LUNAS
                      </>
                    ) : (
                      <>
                        <Clock size={11} /> BELUM LUNAS
                      </>
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark/60">Metode</span>
                  <span className="font-semibold">{methodLabel(receipt.payment_method)}</span>
                </div>
                {receipt.payment_status === "paid" && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-dark/60">Dibayar</span>
                      <span>{formatRp(receipt.amount_paid || receipt.total_amount)}</span>
                    </div>
                    <div className="flex justify-between font-bold">
                      <span className="text-dark/60">Kembalian</span>
                      <span>{formatRp(receipt.change_amount || 0)}</span>
                    </div>
                  </>
                )}
                {receipt.reference_number && (
                  <div className="flex justify-between">
                    <span className="text-dark/60">No. Referensi</span>
                    <span>{receipt.reference_number}</span>
                  </div>
                )}
                {receipt.midtrans_transaction_id && (
                  <div className="flex justify-between">
                    <span className="text-dark/60">ID Transaksi</span>
                    <span className="truncate max-w-[160px]">{receipt.midtrans_transaction_id}</span>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="text-center text-[11px] text-dark/70 space-y-1">
                <p>{restFooter || "Terima kasih telah berkunjung!"}</p>
                <p className="text-[10px] text-dark/40">Simpan struk ini sebagai bukti pembayaran</p>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

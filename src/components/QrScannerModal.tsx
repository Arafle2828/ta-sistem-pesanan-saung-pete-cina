import { useEffect, useRef, useState } from "react";
import { Camera, QrCode, Search, X, AlertCircle } from "lucide-react";

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}

export default function QrScannerModal({ open, onClose, onDetected }: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [manualCode, setManualCode] = useState("");
  const [cameraState, setCameraState] = useState<"idle" | "starting" | "active" | "unsupported" | "error">("idle");
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setManualCode("");
      setCameraState("idle");
      setCameraMessage(null);
      return;
    }

    let cancelled = false;

    async function startScanner() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraState("unsupported");
        setCameraMessage("Browser tidak mendukung akses kamera. Gunakan input kode tagihan atau USB QR scanner di bawah.");
        return;
      }

      setCameraState("starting");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraState("active");

        const BarcodeDetectorCtor = (window as any).BarcodeDetector;
        if (!BarcodeDetectorCtor) {
          setCameraMessage(
            "Kamera aktif, namun deteksi QR otomatis hanya didukung Chrome/Edge modern. Anda tetap bisa mengetik atau scan dengan USB Barcode Scanner di kolom bawah."
          );
          return;
        }

        const detector = new BarcodeDetectorCtor({ formats: ["qr_code"] });
        const scanFrame = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            if (videoRef.current.readyState >= 2) {
              const codes = await detector.detect(videoRef.current);
              if (codes && codes.length > 0 && codes[0].rawValue) {
                stopCamera();
                onDetected(String(codes[0].rawValue).trim());
                return;
              }
            }
          } catch {
            // ignore transient frame errors
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };
        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err: any) {
        if (!cancelled) {
          setCameraState("error");
          setCameraMessage(
            err?.name === "NotAllowedError"
              ? "Izin kamera ditolak. Masukkan kode tagihan secara manual atau gunakan scanner USB di bawah."
              : "Kamera tidak ditemukan/sedang digunakan. Gunakan kolom kode tagihan di bawah."
          );
        }
      }
    }

    startScanner();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, onDetected]);

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    stopCamera();
    onDetected(trimmed);
  };

  return (
    <div className="fixed inset-0 z-50 bg-dark/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-beige-dark shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-beige-dark flex items-center justify-between bg-beige/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <QrCode size={18} />
            </div>
            <div>
              <h3 className="font-bold text-dark text-sm">Scan QR Pembayaran Pelanggan</h3>
              <p className="text-[11px] text-dark/50">
                Arahkan QR tagihan Tunai/Debit pelanggan ke kamera atau ketik kodenya
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="w-8 h-8 rounded-xl border border-beige-dark bg-white flex items-center justify-center text-dark/50 hover:text-dark"
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Camera Preview */}
          <div className="relative rounded-2xl overflow-hidden bg-dark aspect-video flex items-center justify-center border border-beige-dark">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraState === "active" ? "block" : "hidden"}`}
            />
            {cameraState === "active" && (
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="w-44 h-44 border-2 border-gold rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
              </div>
            )}
            {cameraState !== "active" && (
              <div className="text-center px-5 py-6 text-white/70 space-y-2">
                <Camera size={28} className="mx-auto text-gold/80" />
                <p className="text-xs font-medium">
                  {cameraState === "starting"
                    ? "Menyalakan kamera pemindai QR..."
                    : "Kamera tidak aktif"}
                </p>
              </div>
            )}
          </div>

          {cameraMessage && (
            <div className="bg-gold/10 border border-gold/30 rounded-xl p-3 flex items-start gap-2 text-xs text-wood">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{cameraMessage}</span>
            </div>
          )}

          {/* Manual / USB Scanner Input */}
          <form onSubmit={handleManualSubmit} className="space-y-2">
            <label className="text-xs font-bold text-dark/70 block">
              Atau Masukkan / Scan USB Kode Tagihan / Nomor Pesanan
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-dark/40"
                />
                <input
                  type="text"
                  autoFocus
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="Contoh: PAY-ORD-2026... atau ORD-..."
                  className="w-full rounded-xl border border-beige-dark bg-beige/60 pl-9 pr-3 py-2.5 text-sm text-dark outline-none focus:border-primary focus:bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="bg-primary text-white text-xs font-bold px-4 py-2.5 rounded-xl hover:bg-primary-deep transition-colors disabled:opacity-40 shrink-0"
              >
                Cari
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

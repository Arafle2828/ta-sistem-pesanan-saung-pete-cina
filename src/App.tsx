import { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

const CustomerOrder = lazy(() => import("./pages/CustomerOrder"));
const OrderMonitor = lazy(() => import("./pages/OrderMonitor"));
const AdminLayout = lazy(() => import("./pages/AdminLayout"));
const CashierPage = lazy(() => import("./pages/CashierPage"));

function PageFallback() {
  return (
    <div className="min-h-screen bg-beige flex items-center justify-center p-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="w-8 h-8 rounded-full border-3 border-primary/25 border-t-primary animate-spin" />
        <p className="text-sm font-medium text-dark/60">Memuat halaman...</p>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route path="/" element={<CustomerOrder />} />
        <Route path="/order" element={<CustomerOrder />} />
        <Route path="/order/:qrToken" element={<CustomerOrder />} />
        <Route path="/kitchen" element={<OrderMonitor />} />
        <Route path="/kasir" element={<CashierPage standalone />} />
        <Route path="/cashier" element={<CashierPage standalone />} />
        <Route path="/admin" element={<AdminLayout />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

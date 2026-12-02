import { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";

const CustomerOrder = lazy(() => import("./pages/CustomerOrder"));
const OrderMonitor = lazy(() => import("./pages/OrderMonitor"));
const AdminLayout = lazy(() => import("./pages/AdminLayout"));
const CashierPage = lazy(() => import("./pages/CashierPage"));
const LoginPage = lazy(() => import("./pages/LoginPage"));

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
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/kitchen"
          element={
            <ProtectedRoute allowedRoles={["admin", "kitchen", "cashier"]}>
              <OrderMonitor />
            </ProtectedRoute>
          }
        />
        <Route
          path="/kasir"
          element={
            <ProtectedRoute allowedRoles={["admin", "cashier"]}>
              <CashierPage standalone />
            </ProtectedRoute>
          }
        />
        <Route
          path="/cashier"
          element={
            <ProtectedRoute allowedRoles={["admin", "cashier"]}>
              <CashierPage standalone />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={["admin"]}>
              <AdminLayout />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

import { Navigate, Route, Routes } from "react-router-dom";
import CustomerOrder from "./pages/CustomerOrder";
import OrderMonitor from "./pages/OrderMonitor";
import AdminLayout from "./pages/AdminLayout";
import CashierPage from "./pages/CashierPage";

export default function App() {
  return (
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
  );
}


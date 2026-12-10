import { Route, Routes } from 'react-router-dom';
import OrderList from './comandas/OrderList';
import OrderDetail from './comandas/OrderDetail';
import CloseBill from './comandas/CloseBill';

export default function ComandasPage() {
  return (
    <Routes>
      <Route index element={<OrderList />} />
      <Route path=":id" element={<OrderDetail />} />
      <Route path=":id/fechar" element={<CloseBill />} />
    </Routes>
  );
}

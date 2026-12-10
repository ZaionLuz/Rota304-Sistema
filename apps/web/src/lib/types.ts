import type { Addon, VariantGroup } from '@rota/shared';
export interface Category {
  id: number;
  name: string;
  icon: string;
  order: number;
}
export interface Sector {
  id: number;
  name: string;
  icon: string;
  printer?: string | null;
}
export interface Product {
  id: number;
  name: string;
  description: string;
  price: number;
  photoUrl?: string | null;
  categoryId: number;
  sectorId: number;
  active: boolean;
  featured: boolean;
  trackStock: boolean;
  stock: number;
  minStock: number;
  recipe: string;
  variants: VariantGroup[];
  addons: Addon[];
  lowStock: boolean;
}
export interface Menu {
  categories: Category[];
  products: Product[];
  sectors: Sector[];
}

import type { TableStatus, OrderType, ItemOption, BillTotals } from '@rota/shared';
export interface Area {
  id: number;
  name: string;
  order: number;
}
export interface TableInfo {
  id: number;
  number: number;
  areaId: number;
  shape: 'round' | 'square' | 'rect';
  x: number;
  y: number;
  seats: number;
  mergedIntoId: number | null;
  callingBill: boolean;
  status: TableStatus;
  mergedWith: number[];
  mergedIntoNumber: number | null;
  order: null | {
    id: number;
    people: number;
    openedAt: string;
    waiter: { id: number; name: string };
    customerName: string | null;
    partial: number;
    readyTickets: number;
  };
  reservation: null | { id: number; name: string; people: number; date: string; late: boolean };
}
export interface OrderItem {
  id: number;
  productId: number;
  sectorId: number;
  ticketId: number | null;
  name: string;
  unitPrice: number;
  qty: number;
  notes: string;
  options: ItemOption[];
  status: 'PENDING' | 'SENT' | 'CANCELED';
  cancelReason: string | null;
  createdAt: string;
}
export interface Payment {
  id: number;
  method: string;
  amount: number;
  received: number;
  change: number;
  refunded: boolean;
  createdAt: string;
}
export interface Order {
  id: number;
  type: OrderType;
  tableId: number | null;
  table: { id: number; number: number } | null;
  customerName: string | null;
  people: number;
  waiter: { id: number; name: string };
  waiterId: number;
  status: string;
  openedAt: string;
  closedAt: string | null;
  serviceRate: number;
  discountType: 'VALUE' | 'PERCENT' | null;
  discountValue: number;
  couvert: number;
  total: number;
  items: OrderItem[];
  tickets: { id: number; status: string; sectorId: number; createdAt: string; readyAt: string | null }[];
  payments: Payment[];
  totals: BillTotals;
}

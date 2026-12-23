// Shared domain models used by the browser data layer and the React UI.

export interface Settings {
  shopName: string;
  currency: string;
  bwPrice: number;
  colorPrice: number;
  // Cost model (per printed page / per sheet).
  paperCost: number;
  blackInkCost: number;
  colorInkCost: number;
  defaultPaper: string;
  language: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  note: string;
  createdAt: string;
}

export interface PaymentMethod {
  id: string;
  name: string;
  createdAt: string;
}

export interface PrintItem {
  id: string;
  pages: number;
  copies: number;
  color: boolean;
  paperSize: string;
  duplex: boolean;
  unitPrice: number;
  subtotal: number;
  note: string;
}

export type OrderStatus = 'pending' | 'done' | 'cancelled';

export interface Order {
  id: string;
  customerId: string | null;
  customerName: string;
  createdAt: string;
  status: OrderStatus;
  items: PrintItem[];
  totalRevenue: number;
  totalCost: number;
  totalProfit: number;
  paymentMethodId: string | null;
  paymentMethodName: string | null;
  note: string;
}

export interface NewOrder {
  id: string;
  customerId: string | null;
  customerName: string;
  createdAt: string;
  status: OrderStatus;
  items: PrintItem[];
  paymentMethodId: string | null;
  paymentMethodName: string | null;
  note: string;
}

// Returned by getStorageInfo; covers the browser profile's IndexedDB data.
export interface StorageInfo {
  dataDir: string;
  appDir: string;
  appBytes: number;
  dbBytes: number;
  totalBytes: number;
  ordersCount: number;
  customersCount: number;
  paymentMethodsCount: number;
}

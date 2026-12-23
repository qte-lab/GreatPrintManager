// Browser-only data API backed by IndexedDB.

import { computeTotals, repriceItem } from './calc';
import {
  DEFAULT_SETTINGS,
  getAll,
  getOne,
  openDb,
  put,
  remove,
  STORES,
  type SettingsRecord,
} from './db';
import { BACKUP_APP, BACKUP_VERSION } from './backup';
import type {
  BackupData,
  Customer,
  NewOrder,
  Order,
  OrderStatus,
  PaymentMethod,
  PrintItem,
  Settings,
} from './types';

const byCreatedDesc = <T extends { createdAt: string }>(a: T, b: T) =>
  b.createdAt.localeCompare(a.createdAt);
const byCreatedAsc = <T extends { createdAt: string }>(a: T, b: T) =>
  a.createdAt.localeCompare(b.createdAt);

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function getSettings(): Promise<Settings> {
  const record = await getOne<SettingsRecord>(STORES.settings, 1);
  return record?.value ?? DEFAULT_SETTINGS;
}

export const updateSettings = (settings: Settings): Promise<void> =>
  put(STORES.settings, { id: 1, value: settings } satisfies SettingsRecord);

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

export async function listCustomers(): Promise<Customer[]> {
  const rows = await getAll<Customer>(STORES.customers);
  return rows.sort(byCreatedDesc);
}
export const addCustomer = (customer: Customer): Promise<void> =>
  put(STORES.customers, customer);
export const updateCustomer = (customer: Customer): Promise<void> =>
  put(STORES.customers, customer);
export const deleteCustomer = (id: string): Promise<void> =>
  remove(STORES.customers, id);

// ---------------------------------------------------------------------------
// Payment methods
// ---------------------------------------------------------------------------

export async function listPaymentMethods(): Promise<PaymentMethod[]> {
  const rows = await getAll<PaymentMethod>(STORES.paymentMethods);
  return rows.sort(byCreatedAsc);
}
export const addPaymentMethod = (method: PaymentMethod): Promise<void> =>
  put(STORES.paymentMethods, method);
export const updatePaymentMethod = (method: PaymentMethod): Promise<void> =>
  put(STORES.paymentMethods, method);

export async function deletePaymentMethod(id: string): Promise<void> {
  await remove(STORES.paymentMethods, id);
  // Detach the method from history instead of dropping those orders.
  const orders = await getAll<Order>(STORES.orders);
  await Promise.all(
    orders
      .filter((o) => o.paymentMethodId === id)
      .map((o) =>
        put(STORES.orders, {
          ...o,
          paymentMethodId: null,
          paymentMethodName: null,
        })
      )
  );
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export async function createOrder(order: NewOrder): Promise<void> {
  const settings = await getSettings();
  // The shop's current prices always win over whatever the client sent.
  const items = order.items.map((it) => repriceItem(it, settings));
  const totals = computeTotals(items, settings);
  await put(STORES.orders, {
    id: order.id,
    customerId: order.customerId,
    customerName: order.customerName,
    createdAt: order.createdAt,
    status: order.status,
    items,
    totalRevenue: totals.revenue,
    totalCost: totals.cost,
    totalProfit: totals.profit,
    paymentMethodId: order.paymentMethodId,
    paymentMethodName: order.paymentMethodName,
    note: order.note,
  } satisfies Order);
}

export async function listOrders(filter?: string): Promise<Order[]> {
  const rows = await getAll<Order>(STORES.orders);
  const wanted = filter && filter !== 'all' ? filter : null;
  return rows
    .filter((o) => (wanted ? o.status === wanted : true))
    .sort(byCreatedDesc);
}

export async function updateOrderStatus(
  id: string,
  status: OrderStatus
): Promise<void> {
  const order = await getOne<Order>(STORES.orders, id);
  if (!order) return;
  await put(STORES.orders, { ...order, status });
}

export async function setOrderPayment(
  id: string,
  paymentMethodId: string | null,
  paymentMethodName: string | null
): Promise<void> {
  const order = await getOne<Order>(STORES.orders, id);
  if (!order) return;
  await put(STORES.orders, { ...order, paymentMethodId, paymentMethodName });
}

export const deleteOrder = (id: string): Promise<void> =>
  remove(STORES.orders, id);

export async function updateOrder(
  id: string,
  items: PrintItem[],
  note: string
): Promise<void> {
  const existing = await getOne<Order>(STORES.orders, id);
  if (!existing) return;
  const settings = await getSettings();
  const priced = items.map((it) => repriceItem(it, settings));
  const totals = computeTotals(priced, settings);
  await put(STORES.orders, {
    ...existing,
    items: priced,
    note,
    totalRevenue: totals.revenue,
    totalCost: totals.cost,
    totalProfit: totals.profit,
  });
}

// ---------------------------------------------------------------------------
// JSON backup (Settings > Backup & Restore panel)
// ---------------------------------------------------------------------------

export async function exportData(): Promise<BackupData> {
  const [settings, customers, paymentMethods, orders] = await Promise.all([
    getSettings(),
    getAll<Customer>(STORES.customers),
    getAll<PaymentMethod>(STORES.paymentMethods),
    getAll<Order>(STORES.orders),
  ]);
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    settings,
    customers,
    paymentMethods,
    orders,
  };
}

/**
 * Replaces every store in one transaction so a failed import leaves the
 * existing database untouched.
 */
export async function importData(data: BackupData): Promise<void> {
  const db = await openDb();
  const storeNames = [
    STORES.settings,
    STORES.customers,
    STORES.paymentMethods,
    STORES.orders,
  ];
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeNames, 'readwrite');
    for (const name of storeNames) tx.objectStore(name).clear();
    tx.objectStore(STORES.settings).put({
      id: 1,
      value: data.settings,
    } satisfies SettingsRecord);
    for (const customer of data.customers) {
      tx.objectStore(STORES.customers).put(customer);
    }
    for (const method of data.paymentMethods) {
      tx.objectStore(STORES.paymentMethods).put(method);
    }
    for (const order of data.orders) {
      tx.objectStore(STORES.orders).put(order);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('Import transaction failed'));
    tx.onabort = () =>
      reject(tx.error ?? new Error('Import transaction aborted'));
  });
}

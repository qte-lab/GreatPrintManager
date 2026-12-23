// IndexedDB-backed local database. All application data stays inside the
// browser profile and never leaves the device.

import type { Settings } from './types';

export const DB_NAME = 'printshop-web';
// v2 drops the legacy `files` store after file upload/preview was removed.
export const DB_VERSION = 2;

export const STORES = {
  settings: 'settings',
  customers: 'customers',
  paymentMethods: 'payment_methods',
  orders: 'orders',
} as const;

export const DEFAULT_SETTINGS: Settings = {
  shopName: 'Great Print Shop',
  currency: '฿',
  bwPrice: 1,
  colorPrice: 5,
  paperCost: 0.05,
  blackInkCost: 0.11,
  colorInkCost: 0.57,
  defaultPaper: 'A4',
  language: 'en',
};

export interface SettingsRecord {
  id: number;
  value: Settings;
}

let dbPromise: Promise<IDBDatabase> | null = null;

/** Opens (and on first run creates + seeds) the local database. */
export function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      // Remove the old upload store when upgrading from v1.
      if (db.objectStoreNames.contains('files')) {
        db.deleteObjectStore('files');
      }
      if (!db.objectStoreNames.contains(STORES.settings)) {
        db.createObjectStore(STORES.settings, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.customers)) {
        db.createObjectStore(STORES.customers, { keyPath: 'id' }).createIndex(
          'createdAt',
          'createdAt'
        );
      }
      if (!db.objectStoreNames.contains(STORES.paymentMethods)) {
        db.createObjectStore(STORES.paymentMethods, { keyPath: 'id' }).createIndex(
          'createdAt',
          'createdAt'
        );
      }
      if (!db.objectStoreNames.contains(STORES.orders)) {
        db.createObjectStore(STORES.orders, { keyPath: 'id' }).createIndex(
          'createdAt',
          'createdAt'
        );
      }

      // Seed only when the tables are empty, so upgrading never overwrites
      // settings or payment methods the user has customized.
      const tx = req.transaction;
      if (!tx) return;
      const settingsStore = tx.objectStore(STORES.settings);
      const settingsReq = settingsStore.count();
      settingsReq.onsuccess = () => {
        if (settingsReq.result === 0) {
          settingsStore.put({
            id: 1,
            value: DEFAULT_SETTINGS,
          } satisfies SettingsRecord);
        }
      };
      const pmStore = tx.objectStore(STORES.paymentMethods);
      const pmReq = pmStore.count();
      pmReq.onsuccess = () => {
        if (pmReq.result === 0) {
          const now = new Date().toISOString();
          ['Cash', 'Card', 'PromptPay', 'Alipay', 'WechatPay'].forEach((name, i) => {
            pmStore.put({ id: `pm_seed_${i}`, name, createdAt: now });
          });
        }
      };
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB upgrade is blocked'));
  });
  return dbPromise;
}

function run<T>(
  store: string,
  mode: IDBTransactionMode,
  action: (s: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const req = action(tx.objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
      })
  );
}

export const getAll = <T>(store: string): Promise<T[]> =>
  run<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);

export const getOne = <T>(store: string, key: IDBValidKey): Promise<T | undefined> =>
  run<T | undefined>(store, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>);

export const put = <T>(store: string, value: T): Promise<void> =>
  run<IDBValidKey>(store, 'readwrite', (s) => s.put(value)).then(() => undefined);

export const remove = (store: string, key: IDBValidKey): Promise<void> =>
  run<undefined>(store, 'readwrite', (s) => s.delete(key)).then(() => undefined);

export const count = (store: string): Promise<number> =>
  run<number>(store, 'readonly', (s) => s.count());

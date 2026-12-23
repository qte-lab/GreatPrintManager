// JSON backup format, validation and file helpers shared by import/export.

import { computeTotals } from './calc';
import { DEFAULT_SETTINGS } from './db';
import { saveFileViaAndroid } from './android';
import type {
  BackupData,
  Customer,
  Order,
  OrderStatus,
  PaymentMethod,
  PrintItem,
  Settings,
} from './types';

export const BACKUP_APP = 'GreatPrintManager';
export const BACKUP_VERSION = 1;

export type BackupParseResult =
  | { ok: true; data: BackupData }
  | { ok: false; reason: 'invalid-json' | 'invalid-format' };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const str = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

const num = (value: unknown, fallback = 0): number => {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  return Number.isFinite(n) ? n : fallback;
};

const bool = (value: unknown, fallback = false): boolean =>
  typeof value === 'boolean' ? value : fallback;

const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `import_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

const normalizeSettings = (raw: unknown): Settings => {
  const r = isRecord(raw) ? raw : {};
  return {
    shopName: str(r.shopName, DEFAULT_SETTINGS.shopName),
    currency: str(r.currency, DEFAULT_SETTINGS.currency),
    bwPrice: num(r.bwPrice, DEFAULT_SETTINGS.bwPrice),
    colorPrice: num(r.colorPrice, DEFAULT_SETTINGS.colorPrice),
    paperCost: num(r.paperCost, DEFAULT_SETTINGS.paperCost),
    blackInkCost: num(r.blackInkCost, DEFAULT_SETTINGS.blackInkCost),
    colorInkCost: num(r.colorInkCost, DEFAULT_SETTINGS.colorInkCost),
    defaultPaper: str(r.defaultPaper, DEFAULT_SETTINGS.defaultPaper),
    language: str(r.language, DEFAULT_SETTINGS.language),
  };
};

const normalizeCustomer = (raw: unknown): Customer | null => {
  if (!isRecord(raw)) return null;
  const name = str(raw.name).trim();
  if (!name) return null;
  return {
    id: str(raw.id).trim() || uid(),
    name,
    phone: str(raw.phone),
    note: str(raw.note),
    createdAt: str(raw.createdAt) || new Date().toISOString(),
  };
};

const normalizePaymentMethod = (raw: unknown): PaymentMethod | null => {
  if (!isRecord(raw)) return null;
  const name = str(raw.name).trim();
  if (!name) return null;
  return {
    id: str(raw.id).trim() || uid(),
    name,
    createdAt: str(raw.createdAt) || new Date().toISOString(),
  };
};

const normalizeItem = (raw: unknown): PrintItem | null => {
  if (!isRecord(raw)) return null;
  const unitPrice = Math.max(0, num(raw.unitPrice));
  const pages = Math.max(0, Math.trunc(num(raw.pages, 1)));
  const copies = Math.max(0, Math.trunc(num(raw.copies, 1)));
  return {
    id: str(raw.id).trim() || uid(),
    pages,
    copies,
    color: bool(raw.color),
    paperSize: str(raw.paperSize, 'A4'),
    duplex: bool(raw.duplex),
    unitPrice,
    subtotal: Math.max(0, num(raw.subtotal, unitPrice * pages * copies)),
    note: str(raw.note),
  };
};

const ORDER_STATUSES: OrderStatus[] = ['pending', 'done', 'cancelled'];

const normalizeOrder = (
  raw: unknown,
  settings: Settings
): Order | null => {
  if (!isRecord(raw)) return null;
  const items = Array.isArray(raw.items)
    ? raw.items
        .map(normalizeItem)
        .filter((item): item is PrintItem => item !== null)
    : [];
  const computed = computeTotals(items, settings);
  const status = ORDER_STATUSES.includes(raw.status as OrderStatus)
    ? (raw.status as OrderStatus)
    : 'pending';
  return {
    id: str(raw.id).trim() || uid(),
    customerId: typeof raw.customerId === 'string' ? raw.customerId : null,
    customerName: str(raw.customerName),
    createdAt: str(raw.createdAt) || new Date().toISOString(),
    status,
    items,
    totalRevenue: num(raw.totalRevenue, computed.revenue),
    totalCost: num(raw.totalCost, computed.cost),
    totalProfit: num(raw.totalProfit, computed.profit),
    paymentMethodId:
      typeof raw.paymentMethodId === 'string' ? raw.paymentMethodId : null,
    paymentMethodName:
      typeof raw.paymentMethodName === 'string' ? raw.paymentMethodName : null,
    note: str(raw.note),
  };
};

/**
 * Parses and normalizes an exported backup. Unknown fields are dropped and
 * missing fields fall back to safe defaults so old backups stay importable.
 */
export function parseBackup(text: string): BackupParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'invalid-json' };
  }
  if (!isRecord(raw)) return { ok: false, reason: 'invalid-format' };

  const hasKnownField =
    'settings' in raw ||
    'customers' in raw ||
    'paymentMethods' in raw ||
    'orders' in raw;
  if (!hasKnownField) return { ok: false, reason: 'invalid-format' };
  if (raw.settings !== undefined && !isRecord(raw.settings)) {
    return { ok: false, reason: 'invalid-format' };
  }
  for (const key of ['customers', 'paymentMethods', 'orders'] as const) {
    if (raw[key] !== undefined && !Array.isArray(raw[key])) {
      return { ok: false, reason: 'invalid-format' };
    }
  }

  const settings = normalizeSettings(raw.settings);
  const customers = (Array.isArray(raw.customers) ? raw.customers : [])
    .map(normalizeCustomer)
    .filter((item): item is Customer => item !== null);
  const paymentMethods = (
    Array.isArray(raw.paymentMethods) ? raw.paymentMethods : []
  )
    .map(normalizePaymentMethod)
    .filter((item): item is PaymentMethod => item !== null);
  const orders = (Array.isArray(raw.orders) ? raw.orders : [])
    .map((item) => normalizeOrder(item, settings))
    .filter((item): item is Order => item !== null);

  return {
    ok: true,
    data: {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: str(raw.exportedAt) || new Date().toISOString(),
      settings,
      customers,
      paymentMethods,
      orders,
    },
  };
}

export function backupFileName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `greatprint-backup-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(
    now.getDate()
  )}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.json`;
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Saves the backup JSON as a download, or through the Android bridge.
 * Returns true when the native host handled the file and showed its own toast.
 */
export function downloadBackupFile(json: string, name: string): boolean {
  const dataUrl = `data:application/json;charset=utf-8;base64,${toBase64(json)}`;
  // Android WebView ignores <a download> for data URLs; hand the bytes to the
  // native host so they are written into Downloads via MediaStore.
  if (saveFileViaAndroid(dataUrl, name)) return true;
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return false;
}

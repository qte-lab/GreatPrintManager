// Bridge used by the native Miuix shell during the incremental Compose migration.
// IndexedDB stays the single source of truth until every page is migrated natively.

import * as api from './api';
import { langFromUrl, translations, type Lang } from './i18n';
import { getStoredTheme, setTheme, type Theme } from './theme';
import type { PaymentMethod, Settings } from './types';

export type NativeView = 'dashboard' | 'new' | 'customers' | 'orders' | 'settings';

export interface NativeDropdownOption {
  value: string;
  label: string;
}

export interface NativeDropdownRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface NativeDropdownPayload {
  options: NativeDropdownOption[];
  selectedIndex: number;
  rect: NativeDropdownRect;
}

export interface NativeDialogField {
  key: string;
  label: string;
  value?: string;
  multiline?: boolean;
  keyboard?: 'text' | 'number';
  required?: boolean;
}

export interface NativeDialogPayload {
  kind: 'confirm' | 'form';
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  fields?: NativeDialogField[];
}

type Result = Promise<string>;

interface NativeStoreApi {
  setView: (view: string) => Result;
  getSettingsJson: () => Result;
  saveSettingsJson: (json: string) => Result;
  listPaymentMethodsJson: () => Result;
  addPaymentMethodJson: (json: string) => Result;
  updatePaymentMethodJson: (json: string) => Result;
  deletePaymentMethodJson: (id: string) => Result;
  getI18nJson: () => Result;
  getUiStateJson: () => Result;
  setTheme: (theme: string) => Result;
  setLang: (lang: string) => Result;
}

declare global {
  interface Window {
    GreatPrintNativeStore?: NativeStoreApi;
    /** Native shell calls this when a compact (Miuix) or wide (web) nav layout is active. */
    __GreatPrintSetCompactNav?: (compact: boolean) => void;
    /** Native shell resolves a pending dropdown request with the chosen value or null. */
    __GreatPrintDropdownResult?: (id: string, value: string | null) => void;
    /** Native shell resolves a pending dialog request with its result or null. */
    __GreatPrintDialogResult?: (id: string, value: string | null) => void;
  }
}

const OK = JSON.stringify({ ok: true });

async function guarded(fn: () => Result | string): Result {
  try {
    return await fn();
  } catch (error) {
    return JSON.stringify({ ok: false, error: String(error) });
  }
}

function activeLang(): Lang {
  const candidate =
    langFromUrl() ??
    localStorage.getItem('lang') ??
    'en';
  return candidate in translations ? (candidate as Lang) : 'en';
}

let viewHandler: ((view: NativeView) => void) | null = null;

export function registerNativeViewHandler(handler: (view: NativeView) => void): void {
  viewHandler = handler;
}

export function unregisterNativeViewHandler(handler: (view: NativeView) => void): void {
  if (viewHandler === handler) viewHandler = null;
}

/** Tells the native shell that React and IndexedDB are ready for bridge calls. */
export function notifyNativeReady(): void {
  window.GreatPrintBridge?.onReady?.();
}

/** Returns true when running inside the Android native shell. */
export function hasNativeShell(): boolean {
  return typeof window !== 'undefined' && !!window.GreatPrintBridge;
}

const pendingDropdowns = new Map<string, (value: string | null) => void>();
let nextDropdownId = 1;

/**
 * Opens the native Miuix dropdown popup anchored to the given viewport rect.
 * Resolves with the selected option value, or null when dismissed.
 */
export function showNativeDropdown(
  payload: NativeDropdownPayload
): Promise<string | null> {
  const bridge = typeof window !== 'undefined' ? window.GreatPrintBridge : null;
  if (!bridge?.showDropdown) return Promise.resolve(null);
  const id = String(nextDropdownId++);
  return new Promise((resolve) => {
    pendingDropdowns.set(id, resolve);
    try {
      bridge.showDropdown!(id, JSON.stringify(payload));
    } catch {
      pendingDropdowns.delete(id);
      resolve(null);
    }
  });
}

const pendingDialogs = new Map<string, (value: string | null) => void>();
let nextDialogId = 1;

/**
 * Opens a native Miuix glass dialog. Resolves with "confirm" for confirm
 * dialogs, a JSON object string for forms, or null when dismissed.
 */
export function showNativeDialog(
  payload: NativeDialogPayload
): Promise<string | null> {
  const bridge = typeof window !== 'undefined' ? window.GreatPrintBridge : null;
  if (!bridge?.showDialog) return Promise.resolve(null);
  const id = String(nextDialogId++);
  return new Promise((resolve) => {
    pendingDialogs.set(id, resolve);
    try {
      bridge.showDialog!(id, JSON.stringify(payload));
    } catch {
      pendingDialogs.delete(id);
      resolve(null);
    }
  });
}

/**
 * Shows a native Android Toast when running inside the shell. Returns false
 * in a normal browser so callers can fall back to inline web feedback.
 */
export function showNativeToast(message: string): boolean {
  const bridge = typeof window !== 'undefined' ? window.GreatPrintBridge : null;
  if (!bridge?.showToast) return false;
  try {
    bridge.showToast(message);
    return true;
  } catch {
    return false;
  }
}

/** Installs window.GreatPrintNativeStore once, before React renders. */
export function installNativeBridge(): void {
  if (!window.GreatPrintBridge) return;
  // The native Miuix shell owns navigation chrome and system bar insets.
  document.documentElement.dataset.nativeShell = 'true';
  // Default to the compact Miuix navigation until the host reports the width.
  document.documentElement.dataset.nativeCompactNav = 'true';
  window.__GreatPrintSetCompactNav = (compact) => {
    document.documentElement.dataset.nativeCompactNav = compact
      ? 'true'
      : 'false';
  };
  window.__GreatPrintDropdownResult = (id, value) => {
    const resolve = pendingDropdowns.get(id);
    if (!resolve) return;
    pendingDropdowns.delete(id);
    resolve(value ?? null);
  };
  window.__GreatPrintDialogResult = (id, value) => {
    const resolve = pendingDialogs.get(id);
    if (!resolve) return;
    pendingDialogs.delete(id);
    resolve(value ?? null);
  };
  const notifyState = () => window.GreatPrintBridge?.onStateChanged?.();
  window.addEventListener('greatprint:lang', notifyState);
  window.addEventListener('greatprint:theme', notifyState);
  window.GreatPrintNativeStore = {
    setView: (view) =>
      guarded(() => {
        if (view === 'dashboard' || view === 'new' || view === 'customers' ||
            view === 'orders' || view === 'settings') {
          viewHandler?.(view);
        }
        return OK;
      }),
    getSettingsJson: () => guarded(async () => JSON.stringify(await api.getSettings())),
    saveSettingsJson: (json) =>
      guarded(async () => {
        await api.updateSettings(JSON.parse(json) as Settings);
        return OK;
      }),
    listPaymentMethodsJson: () =>
      guarded(async () => JSON.stringify(await api.listPaymentMethods())),
    addPaymentMethodJson: (json) =>
      guarded(async () => {
        await api.addPaymentMethod(JSON.parse(json) as PaymentMethod);
        return OK;
      }),
    updatePaymentMethodJson: (json) =>
      guarded(async () => {
        await api.updatePaymentMethod(JSON.parse(json) as PaymentMethod);
        return OK;
      }),
    deletePaymentMethodJson: (id) =>
      guarded(async () => {
        await api.deletePaymentMethod(id);
        return OK;
      }),
    getI18nJson: () =>
      guarded(() => {
        const lang = activeLang();
        return JSON.stringify({
          lang,
          strings: { ...translations.en, ...translations[lang] },
        });
      }),
    getUiStateJson: () =>
      guarded(() =>
        JSON.stringify({
          theme: getStoredTheme(),
          lang: activeLang(),
          customerMode: localStorage.getItem('customerMode') === '1',
        })
      ),
    setTheme: (theme) =>
      guarded(() => {
        if (theme === 'light' || theme === 'dark' || theme === 'auto') {
          setTheme(theme as Theme);
          window.dispatchEvent(new CustomEvent('greatprint:theme', { detail: theme }));
        }
        return OK;
      }),
    setLang: (lang) =>
      guarded(async () => {
        if (!(lang in translations)) return OK;
        const settings = await api.getSettings();
        await api.updateSettings({ ...settings, language: lang });
        localStorage.setItem('lang', lang);
        window.dispatchEvent(new CustomEvent('greatprint:lang', { detail: lang }));
        return OK;
      }),
  };
}

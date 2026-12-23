// Bridge to the Android WebView host. Present only inside the native app, so
// the browser build keeps its existing behavior unchanged.

export interface AndroidBridge {
  getPlatform(): string;
  saveFile(base64: string, fileName: string, mimeType: string): void;
  setChromeColor(dark: boolean): void;
  onReady?(): void;
  onStateChanged?(): void;
  onViewChanged?(view: string): void;
  showDropdown?(id: string, payloadJson: string): void;
  showDialog?(id: string, payloadJson: string): void;
  showToast?(message: string): void;
  /** Opens the Android system print dialog with a base64 PNG receipt. */
  printReceipt?(base64Png: string, jobName: string): void;
}

declare global {
  interface Window {
    GreatPrintBridge?: AndroidBridge;
  }
}

export function isAndroidApp(): boolean {
  return typeof window !== 'undefined' && !!window.GreatPrintBridge;
}

// The native host pads the WebView for status/navigation bar insets on Android
// 15+. Mark the document so CSS does not add safe-area padding a second time.
if (isAndroidApp() && typeof document !== 'undefined') {
  document.documentElement.dataset.nativeInsets = 'true';
}

export function dataUrlToBase64(
  dataUrl: string
): { base64: string; mimeType: string } {
  const comma = dataUrl.indexOf(',');
  const header = comma >= 0 ? dataUrl.slice(0, comma) : '';
  const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const match = /^data:([^;]+)/.exec(header);
  return {
    base64,
    mimeType: match ? match[1] : 'application/octet-stream',
  };
}

// Returns true when the native host took over the download.
export function saveFileViaAndroid(dataUrl: string, fileName: string): boolean {
  const bridge = typeof window !== 'undefined' ? window.GreatPrintBridge : null;
  if (!bridge) return false;
  const { base64, mimeType } = dataUrlToBase64(dataUrl);
  bridge.saveFile(base64, fileName, mimeType);
  return true;
}

// Returns true when the native host took over the print job.
export function printViaAndroid(dataUrl: string, jobName: string): boolean {
  const bridge = typeof window !== 'undefined' ? window.GreatPrintBridge : null;
  if (!bridge?.printReceipt) return false;
  const { base64 } = dataUrlToBase64(dataUrl);
  bridge.printReceipt(base64, jobName);
  return true;
}

export function setAndroidChromeColor(dark: boolean): void {
  window.GreatPrintBridge?.setChromeColor(dark);
}

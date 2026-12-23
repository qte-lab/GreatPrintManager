// Receipt markup and export. The receipt keeps the original HTML/CSS layout so
// the PNG and PDF exports match the on-screen preview exactly. HTML is rendered
// offscreen by ReceiptModal, then captured with html-to-image and wrapped in a
// PDF by jsPDF.

import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { printViaAndroid, saveFileViaAndroid } from './android';
import type { Order, Settings } from './types';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Builds the receipt fragment. All styling lives in the .receipt CSS block;
// the Japanese brand lines always use the Japanese font regardless of the UI
// language, so every receipt has the same premium look.
export function buildReceiptHtml(
  order: Order,
  settings: Settings,
  paymentName: string | null
): string {
  const cur = settings.currency;
  const fmt = (n: number) => `${cur}${n.toFixed(2)}`;
  // Fixed English date formatting so the receipt never follows the OS locale.
  const date = new Date(order.createdAt).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const customer = esc(order.customerName || 'Walk-in');
  const payment = esc(paymentName || '—');

  const items = order.items
    .map((it) => {
      const name = esc(it.note.trim() || 'Item') + (it.color ? ' (Color)' : '');
      const meta = `${it.pages}×${it.copies} · ${esc(it.paperSize)}${
        it.duplex ? ' · 2-sided' : ''
      }`;
      return `<div class="row"><span class="name">${name}<br><span class="meta">${meta}</span></span><span class="amt">${fmt(
        it.subtotal
      )}</span></div>`;
    })
    .join('');

  const orderNote = order.note.trim()
    ? `<div class="line"></div><div class="note-block"><span class="note-label">Note</span><div>${esc(
        order.note.trim()
      )}</div></div>`
    : '';

  return `<div class="receipt">
  <div class="center">
    <svg class="mark" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M7 8V4h10v4" />
      <path d="M5 8h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2v3H7v-3H5a2 2 0 0 1-2 2v-5a2 2 0 0 1-2-2z" />
      <line x1="7" y1="14" x2="17" y2="14" />
    </svg>
    <div class="brand-en">Great Print</div>
    <div class="brand-jp">グレートプリント</div>
    <div class="brand-jp-sub">一枚一枚、大切に印刷</div>
    <div class="title">RECEIPT</div>
  </div>
  <div class="line"></div>
  <div class="kv"><span>Order No.</span><span>${esc(order.id.slice(0, 8))}</span></div>
  <div class="kv"><span>Date</span><span>${esc(date)}</span></div>
  <div class="kv"><span>Customer</span><span>${customer}</span></div>
  <div class="kv"><span>Payment</span><span>${payment}</span></div>
  <div class="line"></div>
  <div class="row" style="opacity:.7"><span>Items</span><span></span></div>
  ${items}
  ${orderNote}
  <div class="line"></div>
  <div class="total"><span>TOTAL</span><span>${fmt(order.totalRevenue)}</span></div>
  <div class="thanks-jp">ありがとうございました<br>またお越しくださいませ</div>
</div>`;
}

export async function renderReceiptDataUrl(
  element: HTMLElement
): Promise<{ dataUrl: string; width: number; height: number }> {
  if (document.fonts) await document.fonts.ready;
  const dataUrl = await toPng(element, {
    pixelRatio: 3,
    cacheBust: true,
    backgroundColor: '#ffffff',
  });
  return {
    dataUrl,
    width: Math.round(element.offsetWidth * 3),
    height: Math.round(element.offsetHeight * 3),
  };
}

function fileName(order: Order, ext: string): string {
  return `receipt-${order.id.slice(0, 8)}.${ext}`;
}

function triggerDownload(dataUrl: string, name: string): void {
  // Android WebView ignores <a download> for data URLs; hand the bytes to the
  // native host so they are written into Downloads via MediaStore.
  if (saveFileViaAndroid(dataUrl, name)) return;
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function downloadReceiptPng(
  dataUrl: string,
  order: Order
): Promise<void> {
  triggerDownload(dataUrl, fileName(order, 'png'));
}

/**
 * Prints the rendered receipt. Android hands the PNG to the system print
 * service; browsers print an isolated hidden iframe so the app UI is excluded.
 */
export function printReceiptPng(dataUrl: string, order: Order): void {
  const jobName = `receipt-${order.id.slice(0, 8)}`;
  if (printViaAndroid(dataUrl, jobName)) return;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  // Off-screen but laid out at a real width so the image keeps its aspect ratio.
  frame.style.cssText =
    'position:fixed;left:-10000px;top:0;width:420px;height:900px;border:0;';
  frame.srcdoc = `<!doctype html><html><head><title>${jobName}</title><style>
    @page { margin: 8mm; }
    html, body { margin: 0; padding: 0; background: #fff; }
    img { display: block; width: 100%; height: auto; margin: 0 auto; }
  </style></head><body><img src="${dataUrl}" alt=""></body></html>`;
  frame.onload = () => {
    const win = frame.contentWindow;
    if (!win) {
      frame.remove();
      return;
    }
    win.focus();
    win.print();
    // Keep the frame alive until the print dialog has consumed its document.
    window.setTimeout(() => frame.remove(), 60_000);
  };
  document.body.appendChild(frame);
}

export async function downloadReceiptPdf(
  dataUrl: string,
  width: number,
  height: number,
  order: Order
): Promise<void> {
  // The 300px receipt width maps to an 80mm thermal roll.
  const heightMm = (height / width) * 80;
  const pdf = new jsPDF({
    unit: 'mm',
    format: [80, heightMm],
    orientation: 'portrait',
    compress: true,
  });
  pdf.addImage(dataUrl, 'PNG', 0, 0, 80, heightMm);
  // Use a data URL instead of pdf.save()'s Blob URL so the Android bridge can
  // receive the bytes; browsers continue to use the normal <a download> path.
  triggerDownload(pdf.output('datauristring'), fileName(order, 'pdf'));
}

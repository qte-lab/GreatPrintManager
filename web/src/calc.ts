import type { PrintItem, Settings } from './types';

// Cost / profit math. This is now the single source of truth, shared by live
// previews, dashboard stats, and order persistence in the browser data layer.
// - paper: per sheet; sheets = pages * copies, halved when duplex.
// - ink: per printed page (side).

export function itemRevenue(it: PrintItem, s: Settings): number {
  const pages = Math.max(1, it.pages);
  const copies = Math.max(1, it.copies);
  return (it.color ? s.colorPrice : s.bwPrice) * pages * copies;
}

export function itemCost(it: PrintItem, s: Settings): number {
  const pages = Math.max(1, it.pages);
  const copies = Math.max(1, it.copies);
  const sheets = pages * copies * (it.duplex ? 0.5 : 1);
  const inkPages = pages * copies;
  const paper = s.paperCost * sheets;
  const ink = (it.color ? s.colorInkCost : s.blackInkCost) * inkPages;
  return paper + ink;
}

export function itemProfit(it: PrintItem, s: Settings): number {
  return itemRevenue(it, s) - itemCost(it, s);
}

export interface Totals {
  revenue: number;
  cost: number;
  profit: number;
}

export function computeTotals(items: PrintItem[], s: Settings): Totals {
  let revenue = 0;
  let cost = 0;
  for (const it of items) {
    revenue += itemRevenue(it, s);
    cost += itemCost(it, s);
  }
  return { revenue, cost, profit: revenue - cost };
}

// Recomputes unit price & subtotal for a single item from current settings.
export function repriceItem(it: PrintItem, s: Settings): PrintItem {
  const unitPrice = it.color ? s.colorPrice : s.bwPrice;
  const subtotal = itemRevenue(it, s);
  return { ...it, unitPrice, subtotal };
}

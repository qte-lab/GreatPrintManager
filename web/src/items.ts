import { repriceItem } from './calc';
import type { PrintItem, Settings } from './types';

// A row being edited before it is persisted with an order.
export type Draft = PrintItem;

export const uid = () => crypto.randomUUID();

export const PAPER_SIZES = ['A4', 'A3', 'Letter', 'A5'];

/** A manually entered print/copy row; pages are supplied by the user. */
export function makeItemDraft(settings: Settings): Draft {
  return repriceItem(
    {
      id: uid(),
      pages: 1,
      copies: 1,
      color: false,
      paperSize: settings.defaultPaper,
      duplex: false,
      unitPrice: 0,
      subtotal: 0,
      note: '',
    },
    settings
  );
}

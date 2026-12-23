import { useEffect, useMemo, useRef, useState } from 'react';
import Modal, { useModalClose } from './Modal';
import { useI18n } from '../i18n';
import {
  buildReceiptHtml,
  downloadReceiptPdf,
  downloadReceiptPng,
  renderReceiptDataUrl,
} from '../receipt';
import type { Order, Settings } from '../types';

interface Props {
  order: Order;
  settings: Settings;
  onClose: () => void;
}

export default function ReceiptModal({ order, settings, onClose }: Props) {
  const { t } = useI18n();
  const close = useModalClose();
  const paymentName = order.paymentMethodName ?? null;
  const receiptHtml = useMemo(
    () => buildReceiptHtml(order, settings, paymentName),
    [order, settings, paymentName]
  );
  const offscreenRef = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState<{
    dataUrl: string;
    width: number;
    height: number;
  } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const el = offscreenRef.current?.querySelector('.receipt') as HTMLElement | null;
    if (!el) return;
    let cancelled = false;
    setRendered(null);
    setErr('');
    renderReceiptDataUrl(el)
      .then((r) => {
        if (!cancelled) setRendered(r);
      })
      .catch((e) => {
        if (!cancelled) setErr(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [receiptHtml]);

  async function download(kind: 'png' | 'pdf') {
    if (!rendered) return;
    setBusy(true);
    setErr('');
    try {
      if (kind === 'png') {
        await downloadReceiptPng(rendered.dataUrl, order);
      } else {
        await downloadReceiptPdf(
          rendered.dataUrl,
          rendered.width,
          rendered.height,
          order
        );
      }
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={t('ord.receipt')} onClose={onClose}>
      <div
        ref={offscreenRef}
        className="receipt-offscreen"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: receiptHtml }}
      />
      {err && <div className="msg">{err}</div>}
      <div className="receipt-preview">
        {rendered ? (
          <img src={rendered.dataUrl} alt={t('ord.receipt')} />
        ) : (
          <p className="muted">{t('common.loading')}</p>
        )}
      </div>
      <div className="row">
        <button
          className="btn primary"
          disabled={busy || !rendered}
          onClick={() => void download('png')}
        >
          {t('ord.receiptPng')}
        </button>
        <button
          className="btn"
          disabled={busy || !rendered}
          onClick={() => void download('pdf')}
        >
          {t('ord.receiptPdf')}
        </button>
        <button className="btn" onClick={close}>
          {t('common.close')}
        </button>
      </div>
    </Modal>
  );
}

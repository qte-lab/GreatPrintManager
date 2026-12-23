import { useRef, useState } from 'react';
import Modal, { type ModalHandle } from './Modal';
import ItemTable from './ItemTable';
import { useApp } from '../store';
import { useI18n } from '../i18n';
import { repriceItem, computeTotals } from '../calc';
import { makeItemDraft, type Draft } from '../items';
import { showNativeToast } from '../nativeBridge';
import type { Order, PrintItem } from '../types';

interface Props {
  order: Order;
  onClose: () => void;
  onSaved: () => void;
}

// Lets the shop fix an existing order: change pages/copies/color/paper/duplex,
// add or remove items, and edit notes. Saving re-prices the items with the
// current shop settings.
export default function EditOrderModal({ order, onClose, onSaved }: Props) {
  const { settings, customerMode, updateOrder } = useApp();
  const { t } = useI18n();
  const modalRef = useRef<ModalHandle>(null);

  const [drafts, setDrafts] = useState<Draft[]>(() =>
    order.items.map((it) => ({ ...it }))
  );
  const [note, setNote] = useState(order.note);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const totals = computeTotals(drafts, settings);
  const money = (n: number) => `${settings.currency}${n.toFixed(2)}`;

  function update(id: string, patch: Partial<Draft>) {
    setDrafts((ds) =>
      ds.map((d) => (d.id === id ? repriceItem({ ...d, ...patch }, settings) : d))
    );
  }

  function remove(id: string) {
    setDrafts((ds) => ds.filter((d) => d.id !== id));
  }

  function showMsg(text: string) {
    if (!showNativeToast(text)) setMsg(text);
  }

  async function save() {
    if (drafts.length === 0) {
      showMsg(t('new.pleaseAddItems'));
      return;
    }
    setBusy(true);
    try {
      const items: PrintItem[] = drafts.map((d) => ({ ...d }));
      await updateOrder(order.id, items, note.trim());
      onSaved();
      modalRef.current?.close();
    } catch (err) {
      showMsg(t('new.saveFail') + String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal ref={modalRef} title={t('ord.editOrder')} onClose={onClose}>
      {msg && <div className="msg">{msg}</div>}

      <div className="row">
        <button
          className="btn"
          onClick={() => setDrafts((ds) => [...ds, makeItemDraft(settings)])}
        >
          {t('new.addItem')}
        </button>
      </div>

      {drafts.length === 0 ? (
        <p className="muted">{t('new.noItems')}</p>
      ) : (
        <ItemTable
          drafts={drafts}
          settings={settings}
          onChange={update}
          onRemove={remove}
        />
      )}

      <div className="field">
        <label>
          {t('new.orderNote')}
          <input value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>

      <div className="totals-box">
        <div>
          <span className="muted">{t('ord.subtotal')}</span>{' '}
          <b className="big">{money(totals.revenue)}</b>
        </div>
        {!customerMode && (
          <>
            <div>
              <span className="muted">{t('ord.cost')}</span>{' '}
              <b>{money(totals.cost)}</b>
            </div>
            <div>
              <span className="muted">{t('ord.profit')}</span>{' '}
              <b className={totals.profit < 0 ? 'neg' : ''}>
                {money(totals.profit)}
              </b>
            </div>
          </>
        )}
      </div>

      <div className="row">
        <button className="btn primary" disabled={busy} onClick={() => void save()}>
          {t('common.save')}
        </button>
        <button className="btn" onClick={() => modalRef.current?.close()}>
          {t('common.cancel')}
        </button>
      </div>
    </Modal>
  );
}

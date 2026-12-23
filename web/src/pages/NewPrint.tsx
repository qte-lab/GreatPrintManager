import { useState } from 'react';
import { useApp } from '../store';
import { useI18n } from '../i18n';
import Dropdown from '../components/Dropdown';
import ItemTable from '../components/ItemTable';
import { repriceItem, computeTotals } from '../calc';
import { uid, makeItemDraft, type Draft } from '../items';
import { showNativeToast } from '../nativeBridge';
import type { Customer, PrintItem, NewOrder, OrderStatus } from '../types';

const nowIso = () => new Date().toISOString();

export default function NewPrint() {
  const { settings, customers, paymentMethods, createOrder, customerMode } =
    useApp();
  const { t } = useI18n();
  const cur = settings.currency;

  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [newCust, setNewCust] = useState({ name: '', phone: '', note: '' });
  const [showNewCust, setShowNewCust] = useState(false);
  const [paymentId, setPaymentId] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const selectedCustomer = customers.find((c) => c.id === customerId);
  const selectedPayment = paymentMethods.find((m) => m.id === paymentId);

  function addItem() {
    setDrafts((d) => [...d, makeItemDraft(settings)]);
  }

  function update(id: string, patch: Partial<Draft>) {
    setDrafts((ds) =>
      ds.map((d) =>
        d.id === id ? repriceItem({ ...d, ...patch }, settings) : d
      )
    );
  }

  function remove(id: string) {
    setDrafts((ds) => ds.filter((d) => d.id !== id));
  }

  const revenue = drafts.reduce((s, d) => s + d.subtotal, 0);
  const totals = computeTotals(drafts, settings);
  const money = (n: number) => `${cur}${n.toFixed(2)}`;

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
      let custId: string | null = customerId || null;
      let custName = selectedCustomer?.name || '';
      if (showNewCust) {
        if (!newCust.name.trim()) {
          showMsg(t('new.pleaseName'));
          setBusy(false);
          return;
        }
        custId = uid();
        custName = newCust.name.trim();
      }

      const items: PrintItem[] = drafts.map((d) => ({ ...d }));
      const order: NewOrder = {
        id: uid(),
        customerId: custId,
        customerName: custName,
        createdAt: nowIso(),
        status: 'pending' as OrderStatus,
        items,
        paymentMethodId: selectedPayment?.id ?? null,
        paymentMethodName: selectedPayment?.name ?? null,
        note: orderNote.trim(),
      };
      await createOrder(order);

      setDrafts([]);
      setCustomerId('');
      setNewCust({ name: '', phone: '', note: '' });
      setShowNewCust(false);
      setPaymentId('');
      setOrderNote('');
      showMsg(t('new.saved') + money(revenue));
    } catch (err) {
      showMsg(t('new.saveFail') + String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('new.title')}</h1>
        <div className="page-head-actions">
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => void save()}
          >
            {t('new.saveOrder')}
          </button>
        </div>
      </div>
      {msg && <div className="msg">{msg}</div>}

      <section className="panel">
        <h2>{t('new.stepItems')}</h2>
        <div className="row add-actions">
          <button className="btn" onClick={addItem}>
            {t('new.addItem')}
          </button>
        </div>
      </section>

      <section className="panel">
        <h2>{t('new.stepParams')}</h2>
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
      </section>

      <section className="panel">
        <h2>{t('new.stepCustomer')}</h2>
        <div className="radio-cards">
          <label className={'radio-card' + (!showNewCust ? ' checked' : '')}>
            <input
              type="radio"
              name="cust-mode"
              checked={!showNewCust}
              onChange={() => setShowNewCust(false)}
            />
            {t('new.selectExisting')}
          </label>
          <label className={'radio-card' + (showNewCust ? ' checked' : '')}>
            <input
              type="radio"
              name="cust-mode"
              checked={showNewCust}
              onChange={() => setShowNewCust(true)}
            />
            {t('new.newCustomer')}
          </label>
        </div>
        {!showNewCust ? (
          <Dropdown
            value={customerId}
            placeholder={t('new.noCustomer')}
            ariaLabel={t('common.customer')}
            onChange={setCustomerId}
            options={customers.map((c: Customer) => ({
              value: c.id,
              label: c.name + (c.phone ? ` · ${c.phone}` : ''),
            }))}
          />
        ) : (
          <div className="row stack-mobile">
            <input
              placeholder={t('common.name')}
              value={newCust.name}
              onChange={(e) => setNewCust({ ...newCust, name: e.target.value })}
            />
            <input
              placeholder={t('common.phone')}
              value={newCust.phone}
              onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })}
            />
            <input
              placeholder={t('common.note')}
              value={newCust.note}
              onChange={(e) => setNewCust({ ...newCust, note: e.target.value })}
            />
          </div>
        )}

        <div className="field">
          <label>{t('new.paymentMethod')}</label>
          <Dropdown
            value={paymentId}
            placeholder="—"
            onChange={setPaymentId}
            options={paymentMethods.map((m) => ({ value: m.id, label: m.name }))}
          />
        </div>

        <div className="field">
          <label>{t('new.orderNote')}</label>
          <input value={orderNote} onChange={(e) => setOrderNote(e.target.value)} />
        </div>

        <div className="totals-box">
          <div>
            <span className="muted">{t('new.submitTotal')}</span>{' '}
            <b className="big">{money(revenue)}</b>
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
      </section>
    </div>
  );
}

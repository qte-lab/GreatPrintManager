import { useState } from 'react';
import { useApp } from '../store';
import { useI18n, type Keys } from '../i18n';
import Dropdown from '../components/Dropdown';
import ConfirmDialog from '../components/ConfirmDialog';
import EditOrderModal from '../components/EditOrderModal';
import ReceiptModal from '../components/ReceiptModal';
import type { Order, OrderStatus } from '../types';

const statusKey: Record<string, Keys> = {
  pending: 'ord.pending',
  done: 'ord.done',
  cancelled: 'ord.cancelled',
};

export default function Orders() {
  const {
    settings,
    orders,
    paymentMethods,
    setOrderStatus,
    setOrderPayment,
    deleteOrder,
    customerMode,
  } = useApp();
  const { t } = useI18n();
  const cur = settings.currency;

  const [filter, setFilter] = useState<'all' | OrderStatus>('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [pendingDel, setPendingDel] = useState<string | null>(null);
  const [editing, setEditing] = useState<Order | null>(null);
  const [receipt, setReceipt] = useState<Order | null>(null);

  const list = [...orders]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter((o) => (filter === 'all' ? true : o.status === filter));

  const money = (n: number) => `${cur}${n.toFixed(2)}`;

  async function del(id: string) {
    await deleteOrder(id);
  }

  function onSetPayment(o: Order, value: string) {
    if (value === '') {
      setOrderPayment(o.id, null, null);
    } else {
      const m = paymentMethods.find((p) => p.id === value);
      setOrderPayment(o.id, m?.id ?? null, m?.name ?? null);
    }
  }

  return (
    <div className="page">
      <h1>{t('ord.title')}</h1>
      <div className="row">
        {(['all', 'pending', 'done', 'cancelled'] as const).map((f) => (
          <button
            key={f}
            className={filter === f ? 'btn small active' : 'btn small'}
            onClick={() => setFilter(f)}
          >
            {f === 'all' ? t('ord.all') : t(statusKey[f])}
          </button>
        ))}
      </div>

      {list.length === 0 && <p className="muted">{t('ord.noOrders')}</p>}

      {list.map((o) => (
        <div key={o.id} className="order-card">
          <div className="order-head">
            <div>
              <b>{money(o.totalRevenue)}</b>
              <span className="muted">
                {' · '}
                {o.customerName || t('common.walkIn')} ·{' '}
                {new Date(o.createdAt).toLocaleString()}
              </span>
              {!customerMode && (
                <span className="muted">
                  {' · '}
                  {t('ord.cost')} {money(o.totalCost)} / {t('ord.profit')}{' '}
                  <b className={o.totalProfit < 0 ? 'neg' : ''}>
                    {money(o.totalProfit)}
                  </b>
                </span>
              )}
            </div>
            <div>
              <span className={`tag ${o.status}`}>{t(statusKey[o.status])}</span>
              <button
                className="link"
                onClick={() => setExpanded(expanded === o.id ? null : o.id)}
              >
                {expanded === o.id ? t('ord.collapse') : t('ord.expand')}
              </button>
            </div>
          </div>

          {expanded === o.id && (
            <div className="order-detail">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('new.note')}</th>
                      <th>{t('ord.pages')}</th>
                      <th>{t('ord.copies')}</th>
                      <th>{t('ord.color')}</th>
                      <th>{t('ord.paper')}</th>
                      <th>{t('ord.duplex')}</th>
                      <th>{t('ord.subtotal')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {o.items.map((it) => (
                      <tr key={it.id}>
                        <td>{it.note || '—'}</td>
                        <td>{it.pages}</td>
                        <td>{it.copies}</td>
                        <td>{it.color ? t('new.color') : '—'}</td>
                        <td>{it.paperSize}</td>
                        <td>{it.duplex ? t('new.duplex') : '—'}</td>
                        <td>{money(it.subtotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {o.note && (
                <div className="order-note">
                  <span className="muted">{t('common.note')}: </span>
                  {o.note}
                </div>
              )}

              <div className="order-actions">
                <label className="pay-select">
                  {t('ord.payment')}:
                  <Dropdown
                    value={o.paymentMethodId ?? ''}
                    placeholder="—"
                    onChange={(v) => onSetPayment(o, v)}
                    options={paymentMethods.map((m) => ({
                      value: m.id,
                      label: m.name,
                    }))}
                  />
                </label>
                <button className="btn small" onClick={() => setEditing(o)}>
                  {t('ord.edit')}
                </button>
                <button className="btn small" onClick={() => setReceipt(o)}>
                  {t('ord.receipt')}
                </button>
                {o.status !== 'done' && (
                  <button
                    className="btn small"
                    onClick={() => setOrderStatus(o.id, 'done')}
                  >
                    {t('ord.markDone')}
                  </button>
                )}
                {o.status !== 'cancelled' && (
                  <button
                    className="btn small"
                    onClick={() => setOrderStatus(o.id, 'cancelled')}
                  >
                    {t('ord.cancel')}
                  </button>
                )}
                {o.status !== 'pending' && (
                  <button
                    className="btn small"
                    onClick={() => setOrderStatus(o.id, 'pending')}
                  >
                    {t('ord.restore')}
                  </button>
                )}
                <button className="link danger" onClick={() => setPendingDel(o.id)}>
                  {t('common.delete')}
                </button>
              </div>
            </div>
          )}
        </div>
      ))}

      {receipt && (
        <ReceiptModal
          order={receipt}
          settings={settings}
          onClose={() => setReceipt(null)}
        />
      )}

      {editing && (
        <EditOrderModal
          order={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
          }}
        />
      )}

      {pendingDel && (
        <ConfirmDialog
          title={t('common.delete')}
          message={t('ord.confirmDelete')}
          onConfirm={() => {
            void del(pendingDel);
            setPendingDel(null);
          }}
          onClose={() => setPendingDel(null)}
        />
      )}
    </div>
  );
}

import { useApp } from '../store';
import { useI18n, type Keys } from '../i18n';
import type { Order } from '../types';

function isToday(iso: string) {
  const d = new Date(iso);
  const n = new Date();
  return (
    d.getFullYear() === n.getFullYear() &&
    d.getMonth() === n.getMonth() &&
    d.getDate() === n.getDate()
  );
}

const statusKey: Record<string, Keys> = {
  pending: 'ord.pending',
  done: 'ord.done',
  cancelled: 'ord.cancelled',
};

export default function Dashboard({
  onNavigate,
}: {
  onNavigate: (v: 'new' | 'orders') => void;
}) {
  const { settings, orders, customerMode } = useApp();
  const { t } = useI18n();
  const cur = settings.currency;

  const active = (o: Order) => o.status !== 'cancelled';

  const todayOrders = orders.filter((o) => isToday(o.createdAt));
  const sum = (
    list: Order[],
    key: 'totalRevenue' | 'totalCost' | 'totalProfit'
  ) => list.filter(active).reduce((s, o) => s + o[key], 0);

  const todayRevenue = sum(todayOrders, 'totalRevenue');
  const todayCost = sum(todayOrders, 'totalCost');
  const todayProfit = sum(todayOrders, 'totalProfit');
  const totalRevenue = sum(orders, 'totalRevenue');
  const totalCost = sum(orders, 'totalCost');
  const totalProfit = sum(orders, 'totalProfit');

  const recent = [...orders]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);

  const money = (n: number) => `${cur}${n.toFixed(2)}`;

  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('dash.title')}</h1>
        <div className="page-head-actions">
          <button className="btn primary" onClick={() => onNavigate('new')}>
            {t('dash.newOrder')}
          </button>
          <button className="btn" onClick={() => onNavigate('orders')}>
            {t('dash.viewOrders')}
          </button>
        </div>
      </div>
      <div className="cards">
        <div className="card">
          <div className="card-label">{t('dash.todayOrders')}</div>
          <div className="card-value">{todayOrders.length}</div>
        </div>
        <div className="card">
          <div className="card-label">{t('dash.allOrders')}</div>
          <div className="card-value">{orders.length}</div>
        </div>
        {!customerMode && (
          <>
            <div className="card">
              <div className="card-label">{t('dash.todayRevenue')}</div>
              <div className="card-value">{money(todayRevenue)}</div>
            </div>
            <div className="card">
              <div className="card-label">{t('dash.totalRevenue')}</div>
              <div className="card-value">{money(totalRevenue)}</div>
            </div>
            <div className="card">
              <div className="card-label">{t('dash.todayProfit')}</div>
              <div className="card-value">{money(todayProfit)}</div>
            </div>
            <div className="card">
              <div className="card-label">{t('dash.totalProfit')}</div>
              <div className="card-value">{money(totalProfit)}</div>
            </div>
            <div className="card">
              <div className="card-label">{t('dash.todayCost')}</div>
              <div className="card-value">{money(todayCost)}</div>
            </div>
            <div className="card">
              <div className="card-label">{t('dash.totalCost')}</div>
              <div className="card-value">{money(totalCost)}</div>
            </div>
          </>
        )}
      </div>

      <h2>{t('dash.recent')}</h2>
      {recent.length === 0 ? (
        <p className="muted">{t('dash.noOrders')}</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>{t('dash.orderNo')}</th>
              <th>{t('common.customer')}</th>
              <th>{t('common.amount')}</th>
              {!customerMode && <th>{t('dash.profit')}</th>}
              <th>{t('common.status')}</th>
              <th>{t('common.time')}</th>
            </tr>
          </thead>
          <tbody>
            {recent.map((o) => (
              <tr key={o.id}>
                <td data-label={t('dash.orderNo')}>{o.id.slice(0, 8)}</td>
                <td data-label={t('common.customer')}>
                  {o.customerName || t('common.walkIn')}
                </td>
                <td data-label={t('common.amount')}>{money(o.totalRevenue)}</td>
                {!customerMode && (
                  <td
                    data-label={t('dash.profit')}
                    className={o.totalProfit < 0 ? 'neg' : ''}
                  >
                    {money(o.totalProfit)}
                  </td>
                )}
                <td data-label={t('common.status')}>{t(statusKey[o.status])}</td>
                <td data-label={t('common.time')}>
                  {new Date(o.createdAt).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

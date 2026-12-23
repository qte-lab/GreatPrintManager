import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { LANGS, useI18n, type Lang } from '../i18n';
import { getStoredTheme, setTheme, type Theme } from '../theme';
import Modal, { useModalClose } from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import Dropdown from '../components/Dropdown';
import { getStorageInfo } from '../api';
import { hasNativeShell, showNativeDialog } from '../nativeBridge';
import type {
  PaymentMethod,
  Settings as SettingsType,
  StorageInfo,
} from '../types';

const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const papers = ['A4', 'A3', 'Letter', 'A5'];

const fmtBytes = (n: number) => {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
};

const THEMES: Theme[] = ['light', 'dark', 'auto'];
const themeLabelKey = (theme: Theme) =>
  theme === 'light' ? 'set.light' : theme === 'dark' ? 'set.dark' : 'set.auto';

export default function Settings() {
  const { settings, saveSettings, paymentMethods, addPaymentMethod, updatePaymentMethod, deletePaymentMethod, customerMode, setCustomerMode } = useApp();
  const { t, lang, setLang } = useI18n();
  const [s, setS] = useState<SettingsType>(settings);
  const [theme, setThemeState] = useState<Theme>(getStoredTheme());
  const [msg, setMsg] = useState('');
  const [newPm, setNewPm] = useState('');
  const [editing, setEditing] = useState<PaymentMethod | null>(null);
  const [pendingDelPm, setPendingDelPm] = useState<string | null>(null);
  const [storage, setStorage] = useState<StorageInfo | null>(null);

  const loadStorage = async () => {
    setStorage(await getStorageInfo());
  };

  useEffect(() => {
    void loadStorage();
  }, []);

  async function save() {
    await saveSettings(s);
    setMsg(t('set.saved'));
  }

  async function addPm() {
    if (!newPm.trim()) return;
    await addPaymentMethod({
      id: uid(),
      name: newPm.trim(),
      createdAt: nowIso(),
    });
    setNewPm('');
  }

  async function delPm(id: string) {
    await deletePaymentMethod(id);
  }

  function changeTheme(next: Theme) {
    setThemeState(next);
    setTheme(next);
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('set.title')}</h1>
        <button className="btn primary" onClick={save}>
          {t('set.saveSettings')}
        </button>
      </div>
      {msg && <div className="msg">{msg}</div>}

      <section className="panel">
        <h2>{t('set.preferences')}</h2>
        <div className="pref-list">
          <div className="pref-row">
            <div className="pref-text">
              <span className="pref-label">{t('nav.customerMode')}</span>
              <span className="pref-hint">{t('set.customerModeHint')}</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={customerMode}
              aria-label={t('nav.customerMode')}
              className={'switch' + (customerMode ? ' on' : '')}
              onClick={() => setCustomerMode(!customerMode)}
            >
              <span className="switch-knob" />
            </button>
          </div>
          <div className="pref-row">
            <div className="pref-text">
              <span className="pref-label">{t('set.appearance')}</span>
            </div>
            <div
              className="segmented"
              role="group"
              aria-label={t('set.appearance')}
            >
              {THEMES.map((th) => (
                <button
                  key={th}
                  type="button"
                  className={'segment' + (theme === th ? ' active' : '')}
                  aria-pressed={theme === th}
                  onClick={() => changeTheme(th)}
                >
                  {t(themeLabelKey(th))}
                </button>
              ))}
            </div>
          </div>
          <div className="pref-row">
            <div className="pref-text">
              <span className="pref-label">{t('common.language')}</span>
            </div>
            <div className="pref-dropdown">
              <Dropdown
                id="lang"
                value={lang}
                ariaLabel={t('common.language')}
                onChange={(v) => setLang(v as Lang)}
                options={LANGS.map((l) => ({ value: l.code, label: l.label }))}
              />
            </div>
          </div>
        </div>
      </section>

      <section className="panel">
        <h2>{t('set.shopPricing')}</h2>
        <div className="row">
          <label>
            {t('set.shopName')}
            <input
              value={s.shopName}
              onChange={(e) => setS({ ...s, shopName: e.target.value })}
            />
          </label>
          <label>
            {t('set.currency')}
            <input
              value={s.currency}
              onChange={(e) => setS({ ...s, currency: e.target.value })}
            />
          </label>
          <label>
            {t('set.defaultPaper')}
            <Dropdown
              value={s.defaultPaper}
              onChange={(v) => setS({ ...s, defaultPaper: v })}
              options={papers.map((p) => ({ value: p, label: p }))}
            />
          </label>
        </div>
        <div className="row">
          <label>
            {t('set.bwPrice')}
            <input
              type="number"
              step="0.01"
              min="0"
              value={s.bwPrice}
              onChange={(e) =>
                setS({ ...s, bwPrice: parseFloat(e.target.value) || 0 })
              }
            />
          </label>
          <label>
            {t('set.colorPrice')}
            <input
              type="number"
              step="0.01"
              min="0"
              value={s.colorPrice}
              onChange={(e) =>
                setS({ ...s, colorPrice: parseFloat(e.target.value) || 0 })
              }
            />
          </label>
        </div>
        <p className="hint">{t('set.priceHint')}</p>
      </section>

      {!customerMode && (
        <section className="panel">
          <h2>{t('set.costs')}</h2>
          <div className="row">
            <label>
              {t('set.paperCost')}
              <input
                type="number"
                step="0.001"
                min="0"
                value={s.paperCost}
                onChange={(e) =>
                  setS({ ...s, paperCost: parseFloat(e.target.value) || 0 })
                }
              />
            </label>
            <label>
              {t('set.blackInk')}
              <input
                type="number"
                step="0.001"
                min="0"
                value={s.blackInkCost}
                onChange={(e) =>
                  setS({ ...s, blackInkCost: parseFloat(e.target.value) || 0 })
                }
              />
            </label>
            <label>
              {t('set.colorInk')}
              <input
                type="number"
                step="0.001"
                min="0"
                value={s.colorInkCost}
                onChange={(e) =>
                  setS({ ...s, colorInkCost: parseFloat(e.target.value) || 0 })
                }
              />
            </label>
          </div>
          <p className="hint">{t('set.costHint')}</p>
        </section>
      )}

      <section className="panel">
        <div className="panel-head">
          <h2>{t('set.paymentMethods')}</h2>
          <div className="panel-head-actions">
            <input
              placeholder={t('set.paymentName')}
              value={newPm}
              onChange={(e) => setNewPm(e.target.value)}
            />
            <button className="btn primary" onClick={addPm}>
              {t('common.add')}
            </button>
          </div>
        </div>
        <div className="chips">
          {paymentMethods.map((m) => (
            <div key={m.id} className="chip">
              <span>{m.name}</span>
              <button className="link" onClick={() => setEditing({ ...m })}>
                {t('common.edit')}
              </button>
              <button
                className="link danger"
                onClick={() => setPendingDelPm(m.id)}
              >
                {t('common.delete')}
              </button>
            </div>
          ))}
          {paymentMethods.length === 0 && (
            <span className="muted">{t('new.noFiles')}</span>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>{t('set.dataMgmt')}</h2>
          <div className="panel-head-actions">
            <button className="btn" onClick={loadStorage}>
              {t('set.refresh')}
            </button>
          </div>
        </div>
        {storage && (
          <table className="table">
            <tbody>
              <tr>
                <td>{t('set.dataDir')}</td>
                <td>{storage.dataDir}</td>
              </tr>
              <tr>
                <td>{t('set.appDir')}</td>
                <td>{storage.appDir}</td>
              </tr>
              <tr>
                <td>{t('set.appSize')}</td>
                <td>{fmtBytes(storage.appBytes)}</td>
              </tr>
              <tr>
                <td>{t('set.dbSize')}</td>
                <td>{fmtBytes(storage.dbBytes)}</td>
              </tr>
              <tr>
                <td>{t('set.totalSize')}</td>
                <td>{fmtBytes(storage.totalBytes)}</td>
              </tr>
              <tr>
                <td>{t('set.records')}</td>
                <td>
                  {t('set.ordersCount')} {storage.ordersCount} ·{' '}
                  {t('set.customersCount')} {storage.customersCount} ·{' '}
                  {t('set.paymentsCount')} {storage.paymentMethodsCount}
                </td>
              </tr>
            </tbody>
          </table>
        )}
        <p className="hint">{t('set.storageHint')}</p>
      </section>

      {editing && (
        <EditPaymentModal
          method={editing}
          onCancel={() => setEditing(null)}
          onSave={async (m) => {
            if (!m.name.trim()) return;
            await updatePaymentMethod({ ...m, name: m.name.trim() });
            setEditing(null);
          }}
        />
      )}

      {pendingDelPm && (
        <ConfirmDialog
          title={t('common.delete')}
          message={t('set.confirmDeletePm')}
          onConfirm={() => {
            void delPm(pendingDelPm);
            setPendingDelPm(null);
          }}
          onClose={() => setPendingDelPm(null)}
        />
      )}
    </div>
  );
}

// Rendered inside <Modal> so it can trigger the animated close.
function EditPaymentModal({
  method,
  onCancel,
  onSave,
}: {
  method: PaymentMethod;
  onCancel: () => void;
  onSave: (m: PaymentMethod) => Promise<void>;
}) {
  const { t } = useI18n();
  const close = useModalClose();
  const [form, setForm] = useState(method);
  const native = hasNativeShell();

  useEffect(() => {
    if (!native) return;
    let active = true;
    void showNativeDialog({
      kind: 'form',
      title: t('common.edit'),
      confirmLabel: t('common.save'),
      cancelLabel: t('common.cancel'),
      fields: [
        {
          key: 'name',
          label: t('set.paymentName'),
          value: method.name,
          required: true,
        },
      ],
    }).then(async (result) => {
      if (!active) return;
      if (result === null) {
        onCancel();
        return;
      }
      try {
        const values = JSON.parse(result) as Record<string, string>;
        const name = (values.name ?? '').trim();
        if (name) await onSave({ ...method, name });
      } catch (err) {
        console.error('Failed to save payment method', err);
      } finally {
        onCancel();
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (native) return null;

  const submit = async () => {
    await onSave(form);
    close();
  };

  return (
    <Modal title={t('common.edit')} onClose={onCancel}>
      <div className="stack">
        <label>
          {t('set.paymentName')}
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>
        <div className="row">
          <button className="btn primary" onClick={submit}>
            {t('common.save')}
          </button>
          <button className="btn" onClick={close}>
            {t('common.cancel')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { useI18n } from '../i18n';
import Modal, { useModalClose } from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import { hasNativeShell, showNativeDialog } from '../nativeBridge';
import type { Customer } from '../types';

const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

export default function Customers() {
  const { customers, addCustomer, updateCustomer, deleteCustomer } = useApp();
  const { t } = useI18n();
  const [form, setForm] = useState({ name: '', phone: '', note: '' });
  const [msg, setMsg] = useState('');
  const [editing, setEditing] = useState<Customer | null>(null);
  const [pendingDel, setPendingDel] = useState<string | null>(null);

  async function add() {
    if (!form.name.trim()) {
      setMsg(t('cust.pleaseName'));
      return;
    }
    await addCustomer({
      id: uid(),
      name: form.name.trim(),
      phone: form.phone.trim(),
      note: form.note.trim(),
      createdAt: nowIso(),
    });
    setForm({ name: '', phone: '', note: '' });
    setMsg(t('cust.added'));
  }

  async function del(id: string) {
    await deleteCustomer(id);
  }

  return (
    <div className="page">
      <h1>{t('cust.title')}</h1>
      {msg && <div className="msg">{msg}</div>}
      <section className="panel">
        <h2>{t('cust.addCustomer')}</h2>
        <div className="row">
          <input
            placeholder={t('common.name')}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <input
            placeholder={t('common.phone')}
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <input
            placeholder={t('common.note')}
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
          />
          <button className="btn primary" onClick={add}>
            {t('common.add')}
          </button>
        </div>
      </section>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>{t('common.name')}</th>
              <th>{t('common.phone')}</th>
              <th>{t('common.note')}</th>
              <th>{t('cust.created')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {customers.length === 0 && (
              <tr>
                <td colSpan={5} className="muted">
                  {t('cust.noCustomers')}
                </td>
              </tr>
            )}
            {customers.map((c) => (
              <tr key={c.id}>
                <td>{c.name}</td>
                <td>{c.phone}</td>
                <td>{c.note}</td>
                <td>{new Date(c.createdAt).toLocaleDateString()}</td>
                <td>
                  <button className="link" onClick={() => setEditing({ ...c })}>
                    {t('common.edit')}
                  </button>
                  <button
                    className="link danger"
                    onClick={() => setPendingDel(c.id)}
                  >
                    {t('common.delete')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <EditCustomerModal
          customer={editing}
          onCancel={() => setEditing(null)}
          onSave={async (c) => {
            if (!c.name.trim()) {
              return;
            }
            await updateCustomer({ ...c, name: c.name.trim() });
            setEditing(null);
          }}
        />
      )}

      {pendingDel && (
        <ConfirmDialog
          title={t('common.delete')}
          message={t('cust.confirmDelete')}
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

// Rendered inside <Modal> so it can trigger the animated close.
function EditCustomerModal({
  customer,
  onCancel,
  onSave,
}: {
  customer: Customer;
  onCancel: () => void;
  onSave: (c: Customer) => Promise<void>;
}) {
  const { t } = useI18n();
  const close = useModalClose();
  const [form, setForm] = useState(customer);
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
          label: t('common.name'),
          value: customer.name,
          required: true,
        },
        { key: 'phone', label: t('common.phone'), value: customer.phone },
        { key: 'note', label: t('common.note'), value: customer.note },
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
        if (name) {
          await onSave({
            ...customer,
            name,
            phone: values.phone ?? customer.phone,
            note: values.note ?? customer.note,
          });
        }
      } catch (err) {
        console.error('Failed to save customer', err);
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
          {t('common.name')}
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>
        <label>
          {t('common.phone')}
          <input
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
        </label>
        <label>
          {t('common.note')}
          <input
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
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

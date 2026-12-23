import { useI18n } from '../i18n';
import Dropdown from './Dropdown';
import { PAPER_SIZES, type Draft } from '../items';
import type { Settings } from '../types';

interface Props {
  drafts: Draft[];
  settings: Settings;
  onChange: (id: string, patch: Partial<Draft>) => void;
  onRemove: (id: string) => void;
}

// Shared parameter table: used when creating an order and when editing an
// existing one, so both flows stay visually identical.
export default function ItemTable({
  drafts,
  settings,
  onChange,
  onRemove,
}: Props) {
  const { t } = useI18n();
  const money = (n: number) => `${settings.currency}${n.toFixed(2)}`;

  return (
    <div className="table-wrap item-table">
      <table className="table">
        <thead>
          <tr>
            <th>{t('new.note')}</th>
            <th>{t('new.pages')}</th>
            <th>{t('new.copies')}</th>
            <th>{t('new.color')}</th>
            <th>{t('new.paper')}</th>
            <th>{t('new.duplex')}</th>
            <th>{t('new.unitPrice')}</th>
            <th>{t('new.subtotal')}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {drafts.map((d) => (
            <tr key={d.id}>
              <td className="item-note-cell" data-label={t('new.note')}>
                <input
                  className="note-input"
                  placeholder={t('new.note')}
                  value={d.note}
                  onChange={(e) => onChange(d.id, { note: e.target.value })}
                />
              </td>
              <td data-label={t('new.pages')}>
                <input
                  className="num"
                  type="number"
                  min={1}
                  value={d.pages}
                  onChange={(e) =>
                    onChange(d.id, {
                      pages: Math.max(1, parseInt(e.target.value) || 1),
                    })
                  }
                />
              </td>
              <td data-label={t('new.copies')}>
                <input
                  className="num"
                  type="number"
                  min={1}
                  value={d.copies}
                  onChange={(e) =>
                    onChange(d.id, {
                      copies: Math.max(1, parseInt(e.target.value) || 1),
                    })
                  }
                />
              </td>
              <td data-label={t('new.color')}>
                <input
                  type="checkbox"
                  checked={d.color}
                  onChange={(e) => onChange(d.id, { color: e.target.checked })}
                />
              </td>
              <td data-label={t('new.paper')}>
                <Dropdown
                  value={d.paperSize}
                  onChange={(v) => onChange(d.id, { paperSize: v })}
                  options={PAPER_SIZES.map((p) => ({ value: p, label: p }))}
                />
              </td>
              <td data-label={t('new.duplex')}>
                <input
                  type="checkbox"
                  checked={d.duplex}
                  onChange={(e) =>
                    onChange(d.id, { duplex: e.target.checked })
                  }
                />
              </td>
              <td data-label={t('new.unitPrice')}>{money(d.unitPrice)}</td>
              <td data-label={t('new.subtotal')}>{money(d.subtotal)}</td>
              <td className="item-remove-cell">
                <button className="link danger" onClick={() => onRemove(d.id)}>
                  {t('new.remove')}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

import { useApp } from '../store';
import { useI18n, type Keys } from '../i18n';
import Logo from './Logo';

type View = 'dashboard' | 'new' | 'customers' | 'orders' | 'settings';

interface Props {
  view: View;
  onChange: (v: View) => void;
}

const items: { key: View; tkey: Keys }[] = [
  { key: 'dashboard', tkey: 'nav.dashboard' },
  { key: 'new', tkey: 'nav.new' },
  { key: 'customers', tkey: 'nav.customers' },
  { key: 'orders', tkey: 'nav.orders' },
  { key: 'settings', tkey: 'nav.settings' },
];

// Navigation chrome only. Display mode, theme and language now live on the
// Settings page so the sidebar stays focused on page switching.
export default function Sidebar({ view, onChange }: Props) {
  const { settings } = useApp();
  const { t } = useI18n();

  return (
    <>
      <aside className="sidebar">
        <div className="brand">
          <Logo size={26} />
          <span className="brand-name">{settings.shopName || 'PrintShop'}</span>
        </div>
        <nav>
          {items.map((it) => (
            <button
              key={it.key}
              className={view === it.key ? 'nav-btn active' : 'nav-btn'}
              onClick={() => onChange(it.key)}
            >
              {t(it.tkey)}
            </button>
          ))}
        </nav>
      </aside>

      {/* Compact bottom navigation for narrow phone screens. */}
      <nav className="mobile-nav" aria-label="Main navigation">
        {items.map((it) => (
          <button
            key={it.key}
            className={view === it.key ? 'nav-btn active' : 'nav-btn'}
            onClick={() => onChange(it.key)}
          >
            {t(it.tkey)}
          </button>
        ))}
      </nav>
    </>
  );
}

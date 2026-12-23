import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { hasNativeShell, showNativeDropdown } from '../nativeBridge';

export interface DropdownOption {
  value: string;
  label: string;
}

interface Props {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  id?: string;
  className?: string;
  ariaLabel?: string;
}

const MENU_MAX_H = 264;
const ITEM_H = 34;
const GAP = 10;
// Must stay in sync with the dd-out animation duration in styles.css.
const EXIT_MS = 130;

type Phase = 'closed' | 'open' | 'closing';

interface Place {
  top: number;
  left: number;
  width: number;
  maxH: number;
  up: boolean;
}

// Custom-styled replacement for the native <select>, matching the monochrome
// design system and supporting light/dark themes via CSS variables.
// The menu is rendered through a portal with fixed positioning so it is never
// clipped by scroll containers, and it flips above the control whenever there
// is not enough room below it in the viewport.
export default function Dropdown({
  value,
  options,
  onChange,
  placeholder,
  id,
  className,
  ariaLabel,
}: Props) {
  const [phase, setPhase] = useState<Phase>('closed');
  const [place, setPlace] = useState<Place | null>(null);
  const [active, setActive] = useState(-1);
  const [nativeBusy, setNativeBusy] = useState(false);
  const nativeShell = hasNativeShell();
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const closeTimer = useRef<number | null>(null);
  const phaseRef = useRef<Phase>('closed');
  phaseRef.current = phase;
  const selected = options.find((o) => o.value === value);
  const placeholderOffset = placeholder !== undefined ? 1 : 0;

  // Measure the control against the viewport and decide whether the menu
  // opens downward or flips upward. For the upward case the menu is anchored
  // to the control's top using its *actual* rendered height (not the free
  // space above), so a short menu does not leave a large gap before the
  // button. `space` only caps the menu height when content overflows.
  const measure = () => {
    const el = btnRef.current;
    if (!el) return;
    const menu = menuRef.current;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - GAP;
    const above = r.top - GAP;
    const want = Math.min(MENU_MAX_H, options.length * ITEM_H + 10);
    const up = below < want && above > below;
    const contentH = menu ? menu.offsetHeight : want;
    const space = Math.max(96, Math.min(MENU_MAX_H, up ? above : below));
    setPlace({
      top: up ? Math.max(GAP, r.top - contentH - 4) : r.bottom + 4,
      left: r.left,
      width: r.width,
      maxH: space,
      up,
    });
  };

  const openMenu = () => {
    if (closeTimer.current !== null) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    measure();
    setActive(options.findIndex((o) => o.value === value));
    setPhase('open');
  };

  // Play the exit animation, then drop the menu from the DOM.
  const closeMenu = (refocus = true) => {
    if (phaseRef.current !== 'open') return;
    setPhase('closing');
    if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      setPhase('closed');
    }, EXIT_MS);
    if (refocus) btnRef.current?.focus();
  };

  useEffect(
    () => () => {
      if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    },
    []
  );

  // Keep the portaled menu aligned while the page scrolls or the window
  // resizes; without this the menu would drift away from its control.
  useEffect(() => {
    if (phase !== 'open') return;
    const onMove = () => measure();
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, options.length]);

  // After the portaled menu mounts, re-measure with its real height so an
  // upward-anchored menu sits flush against the control (no estimate gap).
  useLayoutEffect(() => {
    if (phase === 'open') measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Close on outside click / Escape. The menu lives in a portal, so it has
  // to be checked separately from the control.
  useEffect(() => {
    if (phase !== 'open') return;
    const onDoc = (e: MouseEvent) => {
      const node = e.target as Node;
      if (rootRef.current?.contains(node) || menuRef.current?.contains(node))
        return;
      closeMenu();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu();
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Keep the keyboard-highlighted option inside the visible menu area.
  useEffect(() => {
    if (phase !== 'open' || active < 0) return;
    const el = menuRef.current?.children[active + placeholderOffset] as
      | HTMLElement
      | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [active, phase, placeholderOffset]);

  function onBtnKeyDown(e: React.KeyboardEvent) {
    if (phase !== 'open') {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(options.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActive(options.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (active >= 0 && options[active]) {
        onChange(options[active].value);
        closeMenu();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu();
    } else if (e.key === 'Tab') {
      closeMenu();
    }
  }

  const commit = (v: string) => {
    onChange(v);
    closeMenu();
  };

  // Inside the native shell the popup menu is rendered by Miuix instead of the
  // web portal, while the trigger keeps its web styling and layout.
  const openNativeMenu = async () => {
    const el = btnRef.current;
    if (!el || nativeBusy) return;
    const r = el.getBoundingClientRect();
    const items = [
      ...(placeholder !== undefined
        ? [{ value: '', label: placeholder }]
        : []),
      ...options,
    ];
    setNativeBusy(true);
    try {
      const result = await showNativeDropdown({
        options: items,
        selectedIndex: items.findIndex((o) => o.value === value),
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
      });
      if (result !== null && result !== value) onChange(result);
    } finally {
      setNativeBusy(false);
    }
  };

  const menu = (
    <ul
      ref={menuRef}
      className={
        'dd-menu dd-portal' +
        (phase === 'closing' ? ' dd-out' : '') +
        (place?.up ? ' drop-up' : '')
      }
      role="listbox"
      style={
        place
          ? {
              top: place.top,
              left: place.left,
              width: place.width,
              maxHeight: place.maxH,
            }
          : undefined
      }
      onMouseDown={(e) => e.preventDefault()}
    >
      {placeholder !== undefined && (
        <li
          className={'dd-item' + (!selected ? ' selected' : '')}
          role="option"
          aria-selected={!selected}
          onClick={() => commit('')}
        >
          {placeholder}
        </li>
      )}
      {options.map((o, i) => (
        <li
          key={o.value}
          className={
            'dd-item' +
            (o.value === value ? ' selected' : '') +
            (i === active ? ' active' : '')
          }
          role="option"
          aria-selected={o.value === value}
          onClick={() => commit(o.value)}
          onMouseEnter={() => setActive(i)}
        >
          {o.label}
        </li>
      ))}
    </ul>
  );

  return (
    <div
      className={
        'dropdown' +
        (phase === 'open' ? ' open' : '') +
        (className ? ' ' + className : '')
      }
      ref={rootRef}
    >
      <button
        ref={btnRef}
        type="button"
        id={id}
        className={'dd-control' + (selected ? '' : ' placeholder')}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={phase === 'open'}
        onClick={() =>
          nativeShell
            ? void openNativeMenu()
            : phase === 'open'
              ? closeMenu()
              : openMenu()
        }
        onKeyDown={onBtnKeyDown}
      >
        <span>{selected ? selected.label : placeholder ?? ''}</span>
        <svg
          className="dd-caret"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {phase !== 'closed' && place && createPortal(menu, document.body)}
    </div>
  );
}

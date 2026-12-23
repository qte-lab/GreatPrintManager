// Light/dark/auto theme handling. The theme choice is persisted in localStorage
// and applied via the data-theme attribute on <html>, which drives the CSS
// variable overrides in styles.css. "auto" follows the OS preference
// (prefers-color-scheme) and updates live when the OS theme changes.

import { setAndroidChromeColor } from './android';

export type Theme = 'light' | 'dark' | 'auto';

const KEY = 'theme';

function systemPref(): 'light' | 'dark' {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function resolve(t: Theme): 'light' | 'dark' {
  return t === 'auto' ? systemPref() : t;
}

function paint(t: Theme) {
  const dark = resolve(t) === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  setAndroidChromeColor(dark);
}

export function getStoredTheme(): Theme {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' || v === 'auto' ? v : 'auto';
}

export function applyTheme(t: Theme) {
  localStorage.setItem(KEY, t);
  paint(t);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('greatprint:theme', { detail: t }));
  }
}

export function setTheme(t: Theme) {
  applyTheme(t);
}

export function toggleTheme(): Theme {
  const next: Theme = getStoredTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  return next;
}

// Applies the stored theme once and keeps it in sync with the OS while set to
// "auto". Call a single time at app startup.
export function initTheme() {
  paint(getStoredTheme());
  if (typeof window !== 'undefined' && window.matchMedia) {
    window
      .matchMedia('(prefers-color-scheme: dark)')
      .addEventListener('change', () => {
        if (getStoredTheme() === 'auto') paint('auto');
      });
  }
}

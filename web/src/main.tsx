import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './fonts/fonts.css';
import './styles.css';
import { applyLangFont, langFromUrl, writeLangToUrl } from './i18n';
import { installNativeBridge } from './nativeBridge';

installNativeBridge();

// Resolve the language before the first paint so the correct font stack
// applies immediately (no flash). A /<lang> URL wins; a bare path is
// refreshed to carry the stored/default language code.
const initialLang =
  langFromUrl() ??
  ((localStorage.getItem('lang') as
    | 'zh-CN'
    | 'zh-TW'
    | 'en'
    | 'ja'
    | 'th') || 'zh-CN');
applyLangFont(initialLang);
if (!langFromUrl()) writeLangToUrl(initialLang);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

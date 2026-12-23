import { useEffect, useState } from 'react';
import { AppProvider, useApp } from './store';
import { I18nProvider } from './i18n';
import Sidebar from './components/Sidebar';
import Dashboard from './pages/Dashboard';
import NewPrint from './pages/NewPrint';
import Customers from './pages/Customers';
import Orders from './pages/Orders';
import Settings from './pages/Settings';
import { initTheme } from './theme';
import {
  notifyNativeReady,
  registerNativeViewHandler,
  unregisterNativeViewHandler,
} from './nativeBridge';

type View = 'dashboard' | 'new' | 'customers' | 'orders' | 'settings';

function Layout() {
  const { loading } = useApp();
  const [view, setView] = useState<View>('dashboard');

  // Apply the persisted theme (light/dark/auto) as early as possible.
  useEffect(() => {
    initTheme();
  }, []);

  // Let the native Miuix shell drive the WebView's active page and know when
  // IndexedDB has finished loading.
  useEffect(() => {
    registerNativeViewHandler(setView);
    return () => unregisterNativeViewHandler(setView);
  }, []);

  useEffect(() => {
    if (!loading) notifyNativeReady();
  }, [loading]);

  // Keep the native shell's selected destination aligned with web navigation.
  useEffect(() => {
    window.GreatPrintBridge?.onViewChanged?.(view);
  }, [view]);

  if (loading) {
    return <div className="loading">…</div>;
  }

  return (
    <div className="layout">
      <Sidebar view={view} onChange={setView} />
      <main className="content">
        {view === 'dashboard' && <Dashboard onNavigate={setView} />}
        {view === 'new' && <NewPrint />}
        {view === 'customers' && <Customers />}
        {view === 'orders' && <Orders />}
        {view === 'settings' && <Settings />}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <I18nProvider>
        <Layout />
      </I18nProvider>
    </AppProvider>
  );
}

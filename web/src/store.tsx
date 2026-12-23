import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import * as api from './api';
import type {
  Settings,
  Customer,
  PaymentMethod,
  Order,
  NewOrder,
  OrderStatus,
  PrintItem,
} from './types';

interface Ctx {
  settings: Settings;
  customers: Customer[];
  paymentMethods: PaymentMethod[];
  orders: Order[];
  loading: boolean;
  // Customer-facing display mode: hides cost & profit everywhere in the UI.
  customerMode: boolean;
  setCustomerMode: (v: boolean) => void;
  // Mutators
  refreshAll: () => Promise<void>;
  saveSettings: (s: Settings) => Promise<void>;
  addCustomer: (c: Customer) => Promise<void>;
  updateCustomer: (c: Customer) => Promise<void>;
  deleteCustomer: (id: string) => Promise<void>;
  addPaymentMethod: (m: PaymentMethod) => Promise<void>;
  updatePaymentMethod: (m: PaymentMethod) => Promise<void>;
  deletePaymentMethod: (id: string) => Promise<void>;
  createOrder: (o: NewOrder) => Promise<void>;
  setOrderStatus: (id: string, status: OrderStatus) => Promise<void>;
  setOrderPayment: (
    id: string,
    paymentMethodId: string | null,
    paymentMethodName: string | null
  ) => Promise<void>;
  deleteOrder: (id: string) => Promise<void>;
  updateOrder: (id: string, items: PrintItem[], note: string) => Promise<void>;
}

const AppCtx = createContext<Ctx | null>(null);

const DEFAULT_SETTINGS: Settings = {
  shopName: 'Great Print Shop',
  currency: '฿',
  bwPrice: 1,
  colorPrice: 5,
  paperCost: 0.05,
  blackInkCost: 0.11,
  colorInkCost: 0.57,
  defaultPaper: 'A4',
  language: 'en',
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  // Display preference, kept per device so it survives restarts without a
  // settings-schema change.
  const [customerMode, setCustomerModeState] = useState<boolean>(
    () => localStorage.getItem('customerMode') === '1'
  );
  const setCustomerMode = useCallback((v: boolean) => {
    setCustomerModeState(v);
    localStorage.setItem('customerMode', v ? '1' : '0');
  }, []);

  const refreshAll = useCallback(async () => {
    const [s, c, p, o] = await Promise.all([
      api.getSettings(),
      api.listCustomers(),
      api.listPaymentMethods(),
      api.listOrders(),
    ]);
    setSettings(s);
    setCustomers(c);
    setPaymentMethods(p);
    setOrders(o);
    setLoading(false);
  }, []);

  useEffect(() => {
    refreshAll().catch((e) => {
      console.error('initial load failed', e);
      setLoading(false);
    });
  }, [refreshAll]);

  const saveSettings = useCallback(
    async (s: Settings) => {
      await api.updateSettings(s);
      setSettings(s);
    },
    []
  );

  const addCustomer = useCallback(async (c: Customer) => {
    await api.addCustomer(c);
    setCustomers((prev) => [c, ...prev]);
  }, []);
  const updateCustomer = useCallback(async (c: Customer) => {
    await api.updateCustomer(c);
    setCustomers((prev) => prev.map((x) => (x.id === c.id ? c : x)));
  }, []);
  const deleteCustomer = useCallback(async (id: string) => {
    await api.deleteCustomer(id);
    setCustomers((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const addPaymentMethod = useCallback(async (m: PaymentMethod) => {
    await api.addPaymentMethod(m);
    setPaymentMethods((prev) => [...prev, m]);
  }, []);
  const updatePaymentMethod = useCallback(async (m: PaymentMethod) => {
    await api.updatePaymentMethod(m);
    setPaymentMethods((prev) => prev.map((x) => (x.id === m.id ? m : x)));
  }, []);
  const deletePaymentMethod = useCallback(async (id: string) => {
    await api.deletePaymentMethod(id);
    setPaymentMethods((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const createOrder = useCallback(async (o: NewOrder) => {
    await api.createOrder(o);
    const fresh = await api.listOrders();
    setOrders(fresh);
  }, []);
  const setOrderStatus = useCallback(async (id: string, status: OrderStatus) => {
    await api.updateOrderStatus(id, status);
    setOrders((prev) => prev.map((x) => (x.id === id ? { ...x, status } : x)));
  }, []);
  const setOrderPayment = useCallback(
    async (
      id: string,
      paymentMethodId: string | null,
      paymentMethodName: string | null
    ) => {
      await api.setOrderPayment(id, paymentMethodId, paymentMethodName);
      setOrders((prev) =>
        prev.map((x) =>
          x.id === id ? { ...x, paymentMethodId, paymentMethodName } : x
        )
      );
    },
    []
  );
  const deleteOrder = useCallback(async (id: string) => {
    await api.deleteOrder(id);
    setOrders((prev) => prev.filter((x) => x.id !== id));
  }, []);
  const updateOrder = useCallback(
    async (id: string, items: PrintItem[], note: string) => {
      await api.updateOrder(id, items, note);
      // Totals are recomputed by the data layer, so refetch instead of patching locally.
      const fresh = await api.listOrders();
      setOrders(fresh);
    },
    []
  );

  return (
    <AppCtx.Provider
      value={{
        settings,
        customers,
        paymentMethods,
        orders,
        loading,
        customerMode,
        setCustomerMode,
        refreshAll,
        saveSettings,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        addPaymentMethod,
        updatePaymentMethod,
        deletePaymentMethod,
        createOrder,
        setOrderStatus,
        setOrderPayment,
        deleteOrder,
        updateOrder,
      }}
    >
      {children}
    </AppCtx.Provider>
  );
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp must be used within AppProvider');
  return c;
}

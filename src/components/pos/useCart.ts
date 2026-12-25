import { useCallback, useEffect, useMemo, useState } from 'react';
import { lineTotalMinor } from '../../lib/currency';
import type { Customer, Product } from '../../types/database';

export interface CartLine {
  key: string;
  product_id: string | null;
  name: string;
  unitMinor: number;
  qtyMinor: number; // hundredths: 100 = 1 unit
}

interface CartState {
  lines: CartLine[];
  customer: Customer | null;
  discountMinor: number;
}

const KEY = 'dukaanos-cart';
const empty: CartState = { lines: [], customer: null, discountMinor: 0 };

/** Cart survives an accidental reload/tab kill (sessionStorage), never across sign-outs. */
export function useCart() {
  const [state, setState] = useState<CartState>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(KEY) ?? '') as CartState;
    } catch {
      return empty;
    }
  });
  useEffect(() => sessionStorage.setItem(KEY, JSON.stringify(state)), [state]);

  const addProduct = useCallback((p: Product, unitMinor: number) => {
    setState((s) => {
      const i = s.lines.findIndex((l) => l.product_id === p.id);
      if (i >= 0) {
        const lines = [...s.lines];
        lines[i] = { ...lines[i]!, qtyMinor: lines[i]!.qtyMinor + 100 };
        return { ...s, lines };
      }
      return { ...s, lines: [...s.lines, { key: p.id, product_id: p.id, name: p.name, unitMinor, qtyMinor: 100 }] };
    });
  }, []);

  const addCustom = useCallback((name: string, unitMinor: number, qtyMinor: number) => {
    setState((s) => ({ ...s, lines: [...s.lines, { key: crypto.randomUUID(), product_id: null, name, unitMinor, qtyMinor }] }));
  }, []);

  const setQty = useCallback((key: string, qtyMinor: number) => {
    setState((s) => ({
      ...s,
      lines: qtyMinor <= 0 ? s.lines.filter((l) => l.key !== key) : s.lines.map((l) => (l.key === key ? { ...l, qtyMinor } : l)),
    }));
  }, []);

  const setCustomer = useCallback((customer: Customer | null) => setState((s) => ({ ...s, customer })), []);
  const setDiscount = useCallback((discountMinor: number) => setState((s) => ({ ...s, discountMinor })), []);
  const clear = useCallback(() => setState(empty), []);

  const subtotalMinor = useMemo(() => state.lines.reduce((a, l) => a + lineTotalMinor(l.qtyMinor, l.unitMinor), 0), [state.lines]);
  const discountMinor = Math.min(state.discountMinor, subtotalMinor);
  const totalMinor = subtotalMinor - discountMinor;
  const count = state.lines.reduce((a, l) => a + l.qtyMinor, 0) / 100;

  return { ...state, discountMinor, subtotalMinor, totalMinor, count, addProduct, addCustom, setQty, setCustomer, setDiscount, clear };
}

export type Cart = ReturnType<typeof useCart>;

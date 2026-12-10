import { create } from 'zustand';
export type ToastKind = 'success' | 'error' | 'warning' | 'info';
interface T {
  id: number;
  text: string;
  kind: ToastKind;
}
export const useToasts = create<{ items: T[] }>(() => ({ items: [] }));
let n = 0;
export function toast(text: string, kind: ToastKind = 'info') {
  const id = ++n;
  useToasts.setState((s) => ({ items: [...s.items, { id, text, kind }] }));
  setTimeout(() => useToasts.setState((s) => ({ items: s.items.filter((i) => i.id !== id) })), kind === 'error' ? 6000 : 3500);
}
export const toastError = (e: unknown) => toast(e instanceof Error ? e.message : 'Algo deu errado', 'error');

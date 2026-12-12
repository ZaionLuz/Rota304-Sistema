/* Barramento de eventos em tempo real: mesma aba e outras abas abertas (BroadcastChannel). */
type Fn = (d: unknown) => void;
const listeners = new Map<string, Set<Fn>>();
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('rota304-demo') : null;
let remote: ((event: string) => void) | null = null;
function fire(event: string, payload: unknown) {
  listeners.get(event)?.forEach((fn) => setTimeout(() => fn(payload)));
}
channel?.addEventListener('message', (m) => { remote?.(m.data.event); fire(m.data.event, m.data.payload); });
export const bus = {
  on: (e: string, fn: Fn) => { if (!listeners.has(e)) listeners.set(e, new Set()); listeners.get(e)!.add(fn); },
  off: (e: string, fn: Fn) => listeners.get(e)?.delete(fn),
  emit: (e: string, payload: unknown, broadcast = false) => {
    fire(e, payload);
    if (broadcast) setTimeout(() => channel?.postMessage({ event: e, payload: JSON.parse(JSON.stringify(payload ?? {})) }), 200);
  },
  /** chamado antes de repassar evento de outra aba (para recarregar o banco) */
  onRemote: (fn: (event: string) => void) => (remote = fn),
};

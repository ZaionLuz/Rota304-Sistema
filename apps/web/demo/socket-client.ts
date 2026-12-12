/* Cliente socket.io do modo demo. */
import { bus } from './bus';
export type Socket = ReturnType<typeof io>;
export function io(_opts?: unknown) {
  return {
    on: (e: string, fn: (d: unknown) => void) => bus.on(e, fn),
    off: (e: string, fn: (d: unknown) => void) => bus.off(e, fn),
    disconnect: () => {},
    connected: true,
  };
}

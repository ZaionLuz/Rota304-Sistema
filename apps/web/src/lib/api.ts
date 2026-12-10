import { useAuth } from './auth';
import { toast } from './toast';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

interface Opts {
  queueable?: boolean;
  raw?: boolean;
}
const QUEUE_KEY = 'rota304.fila-offline';
type Queued = { method: string; path: string; body: unknown; at: number };
const readQueue = (): Queued[] => JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]');
const writeQueue = (q: Queued[]) => {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
  window.dispatchEvent(new Event('fila-offline'));
};
export const pendingCount = () => readQueue().length;

async function request<T>(method: string, path: string, body?: unknown, opts: Opts = {}): Promise<T> {
  const token = useAuth.getState().token;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    if (opts.queueable) {
      writeQueue([...readQueue(), { method, path, body, at: Date.now() }]);
      toast('Sem conexão — salvo no aparelho. Envia sozinho quando a internet voltar.', 'warning');
      return { queued: true } as T;
    }
    throw new ApiError(0, 'Sem conexão com o servidor. Verifique a internet/Wi-Fi.');
  }
  if (res.status === 401 && token) {
    useAuth.getState().logout();
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, data.error ?? `Erro ${res.status}`);
  }
  if (opts.raw) return res as T;
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, b?: unknown, o?: Opts) => request<T>('POST', p, b ?? {}, o),
  put: <T>(p: string, b?: unknown) => request<T>('PUT', p, b ?? {}),
  patch: <T>(p: string, b?: unknown) => request<T>('PATCH', p, b ?? {}),
  del: <T>(p: string, b?: unknown) => request<T>('DELETE', p, b),
  /** Download autenticado (CSV/PDF/backup) */
  async download(p: string, filename: string) {
    const res = await request<Response>('GET', p, undefined, { raw: true });
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: filename }).click();
    URL.revokeObjectURL(url);
  },
};

/** Reenvia a fila offline ao reconectar */
export async function flushQueue() {
  const q = readQueue();
  if (!q.length) return;
  const failed: Queued[] = [];
  for (const item of q) {
    try {
      await request(item.method, item.path, item.body);
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) failed.push(item);
      else toast(`Item offline não sincronizado: ${(e as Error).message}`, 'error');
    }
  }
  writeQueue(failed);
  if (failed.length < q.length) toast(`${q.length - failed.length} lançamento(s) sincronizado(s) ✔`, 'success');
}
window.addEventListener('online', () => void flushQueue());

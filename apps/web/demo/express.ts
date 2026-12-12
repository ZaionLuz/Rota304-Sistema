/* Mini Express para o modo demo: o servidor real roda dentro do navegador. */
type Handler = (req: any, res: any, next: (err?: unknown) => void) => unknown;
type Layer = { method: string | null; path: string; handlers: (Handler | RouterT)[]; end: boolean };
export type RouterT = Handler & { stack: Layer[]; isRouter: true; get: any; post: any; put: any; patch: any; delete: any; use: any };

function compile(path: string, end: boolean) {
  const keys: string[] = [];
  const src = path.replace(/\/$/, '').replace(/:(\w+)/g, (_m, k) => (keys.push(k), '([^/]+)'));
  return { re: new RegExp('^' + src + (end ? '/?$' : '(?=/|$)')), keys };
}

export function Router(): RouterT {
  const stack: Layer[] = [];
  const router = (async (req: any, res: any, out: (e?: unknown) => void) => {
    const base = req.path;
    let i = 0;
    const next = async (err?: unknown): Promise<void> => {
      if (res.finished) return;
      const layer = stack[i++];
      if (!layer) { req.path = base; return out(err); }
      if (layer.method && layer.method !== req.method) return next(err);
      const { re, keys } = compile(layer.path, layer.end);
      const m = base.match(re);
      if (!m) return next(err);
      keys.forEach((k, j) => (req.params[k] = decodeURIComponent(m[j + 1])));
      req.path = layer.end ? base : base.slice(m[0].length) || '/';
      let h = 0;
      const step = async (e?: unknown): Promise<void> => {
        const fn = layer.handlers[h++];
        if (!fn) { req.path = base; return next(e); }
        try {
          if (e !== undefined) {
            if (fn.length === 4) await (fn as any)(e, req, res, step);
            else await step(e);
          } else if (fn.length === 4) await step();
          else await (fn as Handler)(req, res, step);
        } catch (er) {
          await step(er);
        }
      };
      await step(err);
    };
    await next();
  }) as RouterT;
  router.stack = stack;
  router.isRouter = true;
  const add = (method: string | null) => (path: any, ...hs: any[]) => {
    if (typeof path !== 'string') { hs.unshift(path); path = '/'; }
    stack.push({ method, path, handlers: hs, end: method !== null });
    return router;
  };
  router.get = add('GET'); router.post = add('POST'); router.put = add('PUT'); router.patch = add('PATCH'); router.delete = add('DELETE');
  router.use = add(null);
  return router;
}

const express: any = () => Router();
express.Router = Router;
express.json = () => (_req: any, _res: any, next: any) => next();
express.static = () => (_req: any, _res: any, next: any) => next();
export default express;

/** Executa uma requisição no app e devolve uma Response do fetch. */
export async function handle(app: RouterT, method: string, url: URL, headers: Record<string, string>, body: any): Promise<Response> {
  return new Promise((resolve) => {
    let status = 200;
    const hdrs: Record<string, string> = {};
    const res: any = {
      finished: false,
      status(s: number) { status = s; return res; },
      setHeader(k: string, v: string) { hdrs[k.toLowerCase()] = v; return res; },
      json(d: unknown) { hdrs['content-type'] = 'application/json'; return res.send(JSON.stringify(d ?? null)); },
      send(d: any) { if (res.finished) return res; res.finished = true; resolve(new Response(status === 204 ? null : d, { status, headers: hdrs })); return res; },
      sendStatus(s: number) { status = s; return res.send(null); },
      end() { return res.send(null); },
      download() { status = 400; return res.json({ error: 'Backup indisponível no modo demo.' }); },
    };
    const req: any = {
      method, path: url.pathname, url: url.pathname + url.search, params: {}, body,
      query: Object.fromEntries(url.searchParams), headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])),
    };
    app(req, res, (err?: unknown) => {
      if (res.finished) return;
      if (err) { console.error(err); status = 500; return res.json({ error: 'Erro interno.' }); }
      status = 404; res.json({ error: 'Rota da API não encontrada' });
    });
  });
}

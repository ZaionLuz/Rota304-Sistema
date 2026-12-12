/* Modo demo: o servidor Express real (apps/server) roda dentro do navegador.
 * Banco: prisma.ts (em memória + localStorage). Tempo real: bus.ts. Nada sai do aparelho. */
import { Router, handle } from './express';
import { loadStore, resetStore, saveStore } from './prisma';
import { bus } from './bus';
import { authenticate } from '../../server/src/lib/auth';
import { errorHandler, HttpError } from '../../server/src/lib/http';
import { authRouter } from '../../server/src/modules/auth';
import { usersRouter } from '../../server/src/modules/users';
import { menuRouter } from '../../server/src/modules/menu';
import { tablesRouter } from '../../server/src/modules/tables';
import { ordersRouter } from '../../server/src/modules/orders';
import { kitchenRouter } from '../../server/src/modules/kitchen';
import { billingRouter } from '../../server/src/modules/billing';
import { cashRouter } from '../../server/src/modules/cash';
import { reservationsRouter } from '../../server/src/modules/reservations';
import { reportsRouter } from '../../server/src/modules/reports';
import { adminRouter } from '../../server/src/modules/admin';
import { settingsRouter } from '../../server/src/modules/settings';
import { attachRealtime } from '../../server/src/lib/realtime';
import { startWatchers } from '../../server/src/watchers';
import { Server } from './socket-server';

function createApp() {
  const app = Router();
  app.get('/api/health', (_req: any, res: any) => res.json({ ok: true }));
  app.use('/api/auth', authRouter);
  app.use('/api', authenticate);
  app.use('/api/users', usersRouter);
  app.use('/api/menu', menuRouter);
  app.use('/api/tables', tablesRouter);
  app.use('/api/billing', billingRouter);
  app.use('/api/cash', cashRouter);
  app.use('/api/reservations', reservationsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/api/kitchen', kitchenRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api', (_req: any, _res: any, next: any) => next(new HttpError(404, 'Rota da API não encontrada')));
  app.use(errorHandler);
  return app;
}

export async function installDemo() {
  (globalThis as any).process ??= { env: { SEED_DEMO: 'true' }, argv: [] };
  if (!loadStore()) {
    const { seed } = await import('../../server/prisma/seed');
    await seed();
    // demo: caixa já aberto, para o visitante poder fechar contas direto
    const { PrismaClient } = await import('./prisma');
    const db = new PrismaClient();
    if (!(await db.cashSession.findFirst({ where: { closedAt: null } })))
      await db.cashSession.create({ data: { openedById: 1, openingAmount: 20000 } });
    saveStore(true);
  }
  bus.onRemote(() => loadStore()); // outra aba mudou algo: recarrega o banco
  attachRealtime(new Server() as any);
  startWatchers();
  const app = createApp();
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url, location.href);
    if (!url.pathname.startsWith('/api/')) return realFetch(input as any, init);
    const body = init.body ? JSON.parse(String(init.body)) : {};
    const res = await handle(app, (init.method ?? 'GET').toUpperCase(), url, (init.headers as Record<string, string>) ?? {}, body);
    await new Promise((r) => setTimeout(r, 60));
    return res;
  };
}

export function resetDemo() {
  resetStore();
  localStorage.removeItem('rota304.auth');
  location.reload();
}

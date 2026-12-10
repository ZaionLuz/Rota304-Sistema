import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { authenticate } from './lib/auth';
import { errorHandler, HttpError } from './lib/http';
import { authRouter } from './modules/auth';
import { usersRouter } from './modules/users';
import { menuRouter } from './modules/menu';
import { tablesRouter } from './modules/tables';
import { ordersRouter } from './modules/orders';
import { kitchenRouter } from './modules/kitchen';
import { billingRouter } from './modules/billing';
import { cashRouter } from './modules/cash';
import { reservationsRouter } from './modules/reservations';
import { reportsRouter } from './modules/reports';
import { adminRouter } from './modules/admin';
import { settingsRouter } from './modules/settings';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '200mb' }));
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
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
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Rota da API não encontrada')));

  const uploads = path.resolve('uploads');
  fs.mkdirSync(uploads, { recursive: true });
  app.use('/uploads', express.static(uploads));
  // Produção: serve o front compilado
  const web = path.resolve('../web/dist');
  if (fs.existsSync(web)) {
    app.use(express.static(web));
    app.get(/^(?!\/api|\/socket\.io|\/uploads).*/, (_req, res) => res.sendFile(path.join(web, 'index.html')));
  }
  app.use(errorHandler);
  return app;
}

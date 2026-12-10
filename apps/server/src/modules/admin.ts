import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { prisma } from '../db';
import { requirePerm } from '../lib/auth';
import { HttpError, parse } from '../lib/http';
import { audit } from '../lib/audit';
import { emit } from '../lib/realtime';

export const adminRouter = Router();

/** Log de auditoria pesquisável */
adminRouter.get('/audit', requirePerm('auditoria.ver'), async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const action = String(req.query.action ?? '').trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const where = {
    ...(action ? { action } : {}),
    ...(q
      ? {
          OR: [
            { userName: { contains: q } },
            { authorizedBy: { contains: q } },
            { details: { contains: q } },
            { entity: { contains: q } },
            { action: { contains: q } },
          ],
        }
      : {}),
    ...(req.query.from
      ? {
          createdAt: {
            gte: new Date(String(req.query.from) + 'T00:00:00'),
            lte: new Date(String(req.query.to ?? req.query.from) + 'T23:59:59'),
          },
        }
      : {}),
  };
  const [total, rows, actions] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * 50, take: 50 }),
    prisma.auditLog.findMany({ distinct: ['action'], select: { action: true } }),
  ]);
  res.json({ total, page, rows, actions: actions.map((a) => a.action).sort() });
});

// ── Backup / restauração (SQLite)
const dbFile = () => {
  const url = process.env.DATABASE_URL ?? 'file:./rota304.db';
  if (!url.startsWith('file:')) throw new HttpError(400, 'Backup pelo sistema só está disponível com SQLite. No PostgreSQL use pg_dump.');
  return path.resolve('prisma', url.slice(5));
};
const backups = path.resolve('backups');

adminRouter.get('/backup', requirePerm('admin.gerir'), async (req, res) => {
  dbFile();
  fs.mkdirSync(backups, { recursive: true });
  const name = `rota304-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.db`;
  const target = path.join(backups, name);
  await prisma.$executeRawUnsafe(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  await audit(req, 'backup', 'sistema', null, { arquivo: name });
  res.download(target, name);
});

adminRouter.post('/restore', requirePerm('admin.gerir'), async (req, res) => {
  const { data, confirm } = parse(
    z.object({ data: z.string().min(100), confirm: z.literal('RESTAURAR', { error: 'Digite RESTAURAR para confirmar' }) }),
    req.body,
  );
  void confirm;
  const buf = Buffer.from(data.replace(/^data:[^,]*,/, ''), 'base64');
  if (buf.subarray(0, 15).toString() !== 'SQLite format 3') throw new HttpError(400, 'Arquivo inválido: não é um backup SQLite do sistema');
  const file = dbFile();
  fs.mkdirSync(backups, { recursive: true });
  // guarda o banco atual antes de substituir
  await prisma.$executeRawUnsafe(`VACUUM INTO '${path.join(backups, `antes-da-restauracao-${Date.now()}.db`).replace(/'/g, "''")}'`);
  await prisma.$disconnect();
  fs.writeFileSync(file, buf);
  for (const ext of ['-wal', '-shm', '-journal']) fs.rmSync(file + ext, { force: true });
  await prisma.$connect();
  if (!(await prisma.user.count({ where: { role: 'ADMIN', active: true } })))
    throw new HttpError(500, 'Backup restaurado não tem administrador ativo!');
  await audit(req, 'restaurar_backup', 'sistema', null, { bytes: buf.length });
  ['menu', 'tables', 'orders', 'kitchen', 'cash', 'reservations', 'settings'].forEach((e) => emit(e));
  res.json({ ok: true });
});

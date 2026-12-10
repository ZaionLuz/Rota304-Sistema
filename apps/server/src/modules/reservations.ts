import { Router } from 'express';
import { z } from 'zod';
import { reservationSchema } from '@rota/shared';
import { prisma } from '../db';
import { requirePerm } from '../lib/auth';
import { HttpError, idParam, notFound, parse } from '../lib/http';
import { audit } from '../lib/audit';
import { emit } from '../lib/realtime';
import { getSettings } from '../lib/settings';

export const reservationsRouter = Router();
reservationsRouter.use(requirePerm('reservas.gerir'));
const changed = () => {
  emit('reservations');
  emit('tables');
};

reservationsRouter.get('/', async (req, res) => {
  const from = req.query.from ? new Date(String(req.query.from) + 'T00:00:00') : new Date(new Date().setHours(0, 0, 0, 0));
  const to = req.query.to ? new Date(String(req.query.to) + 'T23:59:59') : new Date(from.getTime() + 86400e3 - 1);
  const s = await getSettings();
  const list = await prisma.reservation.findMany({
    where: { date: { gte: from, lte: to } },
    include: { table: { select: { number: true } } },
    orderBy: { date: 'asc' },
  });
  res.json(
    list.map((r) => ({ ...r, late: r.status === 'CONFIRMED' && Date.now() > r.date.getTime() + s.reservationToleranceMinutes * 60e3 })),
  );
});

/** Evita duas reservas na mesma mesa com menos de 2h de diferença */
async function checkConflict(tableId: number | null | undefined, date: Date, ignoreId?: number) {
  if (!tableId) return;
  const c = await prisma.reservation.findFirst({
    where: {
      tableId,
      status: 'CONFIRMED',
      id: { not: ignoreId },
      date: { gt: new Date(date.getTime() - 2 * 3600e3), lt: new Date(date.getTime() + 2 * 3600e3) },
    },
  });
  if (c)
    throw new HttpError(
      409,
      `Mesa já reservada para ${c.name} às ${c.date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Fortaleza' })}`,
    );
}

reservationsRouter.post('/', async (req, res) => {
  const d = parse(reservationSchema, req.body);
  const date = new Date(d.date);
  await checkConflict(d.tableId, date);
  const r = await prisma.reservation.create({ data: { ...d, date } });
  await audit(req, 'criar', 'reserva', r.id, { nome: r.name, data: r.date, pessoas: r.people });
  changed();
  res.status(201).json(r);
});
reservationsRouter.put('/:id', async (req, res) => {
  const id = idParam(req);
  const d = parse(reservationSchema, req.body);
  const date = new Date(d.date);
  await checkConflict(d.tableId, date, id);
  const r = await prisma.reservation.update({ where: { id }, data: { ...d, date } });
  changed();
  res.json(r);
});
reservationsRouter.patch('/:id/status', async (req, res) => {
  const id = idParam(req);
  const { status } = parse(z.object({ status: z.enum(['CONFIRMED', 'SEATED', 'CANCELED', 'NO_SHOW']) }), req.body);
  if (!(await prisma.reservation.findUnique({ where: { id } }))) throw notFound('Reserva');
  const r = await prisma.reservation.update({ where: { id }, data: { status } });
  await audit(req, `reserva_${status.toLowerCase()}`, 'reserva', id, { nome: r.name });
  changed();
  res.json(r);
});

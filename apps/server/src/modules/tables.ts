import { Router } from 'express';
import { z } from 'zod';
import { tableSchema } from '@rota/shared';
import { prisma } from '../db';
import { requirePerm } from '../lib/auth';
import { HttpError, idParam, notFound, parse } from '../lib/http';
import { audit } from '../lib/audit';
import { emit } from '../lib/realtime';
import { orderInclude, partialTotals, tableStatus } from '../services/orders';
import { getSettings } from '../lib/settings';

export const tablesRouter = Router();
export const tablesChanged = () => emit('tables');

/** Mapa completo com status derivado */
tablesRouter.get('/', requirePerm('mesas.ver', 'reservas.gerir'), async (_req, res) => {
  const settings = await getSettings();
  const now = Date.now();
  const [areas, tables, orders, reservations] = await Promise.all([
    prisma.area.findMany({ orderBy: { order: 'asc' } }),
    prisma.table.findMany({ orderBy: { number: 'asc' } }),
    prisma.order.findMany({ where: { status: 'OPEN', tableId: { not: null } }, include: orderInclude }),
    prisma.reservation.findMany({
      where: { status: 'CONFIRMED', tableId: { not: null }, date: { gte: new Date(now - 3 * 3600e3), lte: new Date(now + 2 * 3600e3) } },
      orderBy: { date: 'asc' },
    }),
  ]);
  res.json({
    areas,
    tables: tables.map((t) => {
      const masterId = t.mergedIntoId ?? t.id;
      const master = tables.find((x) => x.id === masterId)!;
      const o = orders.find((x) => x.tableId === masterId) ?? null;
      const r = reservations.find((x) => x.tableId === t.id) ?? null;
      const late = r ? now > r.date.getTime() + settings.reservationToleranceMinutes * 60e3 : false;
      return {
        ...t,
        status: tableStatus(o, master.callingBill, !!r),
        mergedWith: tables.filter((x) => x.mergedIntoId === t.id).map((x) => x.number),
        mergedIntoNumber: t.mergedIntoId ? master.number : null,
        order: o && {
          id: o.id,
          people: o.people,
          openedAt: o.openedAt,
          waiter: o.waiter,
          customerName: o.customerName,
          partial: partialTotals(o).total,
          readyTickets: o.tickets.filter((x) => x.status === 'READY').length,
        },
        reservation: r && { id: r.id, name: r.name, people: r.people, date: r.date, late },
      };
    }),
  });
});

// ── Layout / cadastro (gerente)
tablesRouter.put('/layout', requirePerm('mesas.editarLayout'), async (req, res) => {
  const items = parse(z.array(z.object({ id: z.number().int(), x: z.number().int(), y: z.number().int() })), req.body);
  await prisma.$transaction(items.map((i) => prisma.table.update({ where: { id: i.id }, data: { x: i.x, y: i.y } })));
  tablesChanged();
  res.json({ ok: true });
});
tablesRouter.post('/', requirePerm('mesas.editarLayout'), async (req, res) => {
  const d = parse(tableSchema, req.body);
  if (await prisma.table.findUnique({ where: { number: d.number } })) throw new HttpError(409, `Já existe a mesa ${d.number}`);
  const t = await prisma.table.create({ data: d });
  await audit(req, 'criar', 'mesa', t.id, { number: t.number });
  tablesChanged();
  res.status(201).json(t);
});
tablesRouter.put('/:id', requirePerm('mesas.editarLayout'), async (req, res) => {
  const t = await prisma.table.update({ where: { id: idParam(req) }, data: parse(tableSchema, req.body) });
  tablesChanged();
  res.json(t);
});
tablesRouter.delete('/:id', requirePerm('mesas.editarLayout'), async (req, res) => {
  const id = idParam(req);
  if (await prisma.order.count({ where: { tableId: id } }))
    throw new HttpError(409, 'Mesa tem histórico de comandas e não pode ser excluída');
  await prisma.reservation.updateMany({ where: { tableId: id }, data: { tableId: null } });
  await prisma.table.delete({ where: { id } });
  await audit(req, 'excluir', 'mesa', id);
  tablesChanged();
  res.status(204).end();
});
const areaSchema = z.object({ name: z.string().trim().min(2, 'Nome do setor muito curto'), order: z.number().int().default(0) });
tablesRouter.post('/areas', requirePerm('mesas.editarLayout'), async (req, res) => {
  const a = await prisma.area.create({ data: parse(areaSchema, req.body) });
  tablesChanged();
  res.status(201).json(a);
});
tablesRouter.put('/areas/:id', requirePerm('mesas.editarLayout'), async (req, res) => {
  const a = await prisma.area.update({ where: { id: idParam(req) }, data: parse(areaSchema, req.body) });
  tablesChanged();
  res.json(a);
});
tablesRouter.delete('/areas/:id', requirePerm('mesas.editarLayout'), async (req, res) => {
  const id = idParam(req);
  if (await prisma.table.count({ where: { areaId: id } })) throw new HttpError(409, 'Remova ou mova as mesas deste setor antes');
  await prisma.area.delete({ where: { id } });
  tablesChanged();
  res.status(204).end();
});

// ── Operação
/** Juntar mesas: as outras passam a apontar para a principal; comandas abertas são unificadas. */
tablesRouter.post('/:id/merge', requirePerm('comandas.lancar'), async (req, res) => {
  const id = idParam(req);
  const { tableIds } = parse(z.object({ tableIds: z.array(z.number().int()).min(1, 'Escolha as mesas para juntar') }), req.body);
  const master = await prisma.table.findUnique({ where: { id } });
  if (!master || master.mergedIntoId) throw new HttpError(400, 'Mesa principal inválida');
  await prisma.$transaction(async (tx) => {
    let target = await tx.order.findFirst({ where: { tableId: id, status: 'OPEN' } });
    for (const tid of tableIds.filter((t) => t !== id)) {
      const t = await tx.table.findUnique({ where: { id: tid } });
      if (!t) throw notFound('Mesa');
      if (t.mergedIntoId) throw new HttpError(409, `Mesa ${t.number} já está junta com outra`);
      await tx.table.updateMany({ where: { mergedIntoId: tid }, data: { mergedIntoId: id } });
      await tx.table.update({ where: { id: tid }, data: { mergedIntoId: id, callingBill: false } });
      const other = await tx.order.findFirst({ where: { tableId: tid, status: 'OPEN' } });
      if (!other) continue;
      if (!target) {
        target = await tx.order.update({ where: { id: other.id }, data: { tableId: id } });
        continue;
      }
      await tx.orderItem.updateMany({ where: { orderId: other.id }, data: { orderId: target.id } });
      await tx.ticket.updateMany({ where: { orderId: other.id }, data: { orderId: target.id } });
      await tx.order.update({ where: { id: target.id }, data: { people: target.people + other.people } });
      await tx.order.update({ where: { id: other.id }, data: { status: 'MERGED', closedAt: new Date() } });
    }
  });
  await audit(req, 'juntar_mesas', 'mesa', id, { mesas: tableIds });
  tablesChanged();
  emit('orders');
  res.json({ ok: true });
});

/** Separar: desfaz a junção (a comanda fica na mesa principal). */
tablesRouter.post('/:id/split', requirePerm('comandas.lancar'), async (req, res) => {
  const id = idParam(req);
  await prisma.table.updateMany({ where: { mergedIntoId: id }, data: { mergedIntoId: null } });
  await audit(req, 'separar_mesas', 'mesa', id);
  tablesChanged();
  res.json({ ok: true });
});

/** Cliente pediu a conta (sinal no mapa) */
tablesRouter.post('/:id/bill-request', requirePerm('comandas.lancar'), async (req, res) => {
  const { calling } = parse(z.object({ calling: z.boolean() }), req.body);
  const t = await prisma.table.update({ where: { id: idParam(req) }, data: { callingBill: calling } });
  if (calling) emit('notify', { text: `🧾 Mesa ${t.number} pediu a conta`, kind: 'warning' });
  tablesChanged();
  res.json(t);
});

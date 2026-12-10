import { Router } from 'express';
import { ticketStatusSchema, ORDER_TYPE_LABEL, type OrderType } from '@rota/shared';
import { prisma } from '../db';
import { requirePerm } from '../lib/auth';
import { HttpError, idParam, notFound, parse } from '../lib/http';
import { emit, emitTo } from '../lib/realtime';
import { audit } from '../lib/audit';

export const kitchenRouter = Router();

const include = {
  items: { orderBy: { id: 'asc' as const } },
  sector: true,
  order: {
    select: {
      id: true,
      type: true,
      customerName: true,
      people: true,
      table: { select: { number: true } },
      waiter: { select: { id: true, name: true } },
    },
  },
};

kitchenRouter.get('/', requirePerm('cozinha.ver', 'comandas.lancar'), async (req, res) => {
  const sectorId = Number(req.query.sectorId) || undefined;
  const delivered = req.query.delivered === '1';
  const tickets = await prisma.ticket.findMany({
    where: {
      sectorId,
      OR: [
        { status: { in: ['NEW', 'PREPARING', 'READY'] } },
        ...(delivered ? [{ status: 'DELIVERED', deliveredAt: { gte: new Date(Date.now() - 60 * 60e3) } }] : []),
      ],
    },
    include,
    orderBy: { createdAt: 'asc' },
  });
  res.json(
    tickets
      .map((t) => ({
        ...t,
        label: t.order.table
          ? `Mesa ${t.order.table.number}`
          : `${ORDER_TYPE_LABEL[t.order.type as OrderType]} · ${t.order.customerName ?? '#' + t.order.id}`,
        items: t.items.map(({ optionsJson, ...i }) => ({ ...i, options: JSON.parse(optionsJson) })),
      }))
      .filter((t) => t.items.some((i) => i.status !== 'CANCELED')),
  );
});

const NEXT: Record<string, string[]> = {
  NEW: ['PREPARING', 'READY'],
  PREPARING: ['READY', 'NEW'],
  READY: ['DELIVERED', 'PREPARING'],
  DELIVERED: ['READY'],
};

kitchenRouter.patch('/:id', requirePerm('cozinha.ver', 'comandas.lancar'), async (req, res) => {
  const { status } = parse(ticketStatusSchema, req.body);
  const t = await prisma.ticket.findUnique({ where: { id: idParam(req) }, include });
  if (!t) throw notFound('Pedido');
  if (!NEXT[t.status].includes(status)) throw new HttpError(409, 'Mudança de status inválida (talvez outra pessoa já atualizou)');
  const now = new Date();
  const updated = await prisma.ticket.update({
    where: { id: t.id },
    data: {
      status,
      ...(status === 'PREPARING' && !t.startedAt ? { startedAt: now } : {}),
      ...(status === 'READY' ? { readyAt: now, startedAt: t.startedAt ?? now } : {}),
      ...(status === 'DELIVERED' ? { deliveredAt: now } : {}),
    },
  });
  const label = t.order.table ? `Mesa ${t.order.table.number}` : (t.order.customerName ?? `#${t.order.id}`);
  if (status === 'READY') {
    emitTo(t.order.waiter.id, 'notify', { text: `✅ ${label}: pedido pronto (${t.sector.name})`, kind: 'success', ticketId: t.id });
    emit('ticket:ready', { ticketId: t.id, label, sector: t.sector.name, waiterId: t.order.waiter.id });
  }
  if (status === 'DELIVERED' && t.status !== 'READY') await audit(req, 'entregar', 'pedido', t.id, {});
  emit('kitchen');
  emit('orders');
  emit('tables');
  res.json(updated);
});

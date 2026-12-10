import { Router } from 'express';
import { z } from 'zod';
import { calcBill, closeOrderSchema, managerAuthSchema, PAYMENT_METHODS, settlePayments } from '@rota/shared';
import { prisma } from '../db';
import { authorizeManager, requirePerm } from '../lib/auth';
import { HttpError, idParam, notFound, parse } from '../lib/http';
import { audit } from '../lib/audit';
import { emit } from '../lib/realtime';
import { billItems, getOpenOrder, orderInclude } from '../services/orders';
import { requireOpenSession } from '../services/cash';
import { fiscalEnabled } from '../services/fiscal';
import { orderView } from './orders';

export const billingRouter = Router();
billingRouter.use(requirePerm('comandas.fechar'));
const changed = () => {
  emit('orders');
  emit('tables');
  emit('cash');
};
const paidSoFar = (o: { payments: { amount: number; refunded: boolean }[] }) =>
  o.payments.filter((p) => !p.refunded).reduce((s, p) => s + p.amount, 0);

/** Histórico de comandas fechadas/canceladas (para reimprimir, reabrir) */
billingRouter.get('/history', async (req, res) => {
  const day = req.query.date ? new Date(String(req.query.date) + 'T00:00:00') : new Date(new Date().setHours(0, 0, 0, 0));
  const orders = await prisma.order.findMany({
    where: { status: { in: ['CLOSED', 'CANCELED'] }, closedAt: { gte: day, lt: new Date(day.getTime() + 86400e3) } },
    include: orderInclude,
    orderBy: { closedAt: 'desc' },
  });
  res.json(orders.map(orderView));
});

/** Pagamento parcial com a comanda ainda aberta (ex.: um cliente paga sua parte e vai embora) */
billingRouter.post('/:id/payments', async (req, res) => {
  const id = idParam(req);
  const d = parse(
    z.object({ method: z.enum(PAYMENT_METHODS), amount: z.number().int().positive(), received: z.number().int().optional() }),
    req.body,
  );
  const session = await requireOpenSession();
  const o = await getOpenOrder(id);
  const t = calcBill({
    items: billItems(o.items),
    serviceRate: o.serviceRate,
    couvert: o.couvert,
    people: o.people,
    discountType: o.discountType as never,
    discountValue: o.discountValue,
  });
  const r = settlePayments(t.total - paidSoFar(o), [d]);
  await prisma.payment.create({ data: { orderId: id, ...r.payments[0], cashSessionId: session.id } });
  await audit(req, 'pagamento_parcial', 'comanda', id, { forma: d.method, valor: d.amount });
  changed();
  res.status(201).json({ change: r.change, order: orderView(await getOpenOrder(id)) });
});

/** Estornar um pagamento parcial (gerente) */
billingRouter.post('/:id/payments/:pid/refund', async (req, res) => {
  const id = idParam(req);
  const manager = await authorizeManager(parse(z.object({ auth: managerAuthSchema }), req.body).auth);
  await getOpenOrder(id);
  const p = await prisma.payment.findFirst({ where: { id: idParam(req, 'pid'), orderId: id, refunded: false } });
  if (!p) throw notFound('Pagamento');
  await prisma.payment.update({ where: { id: p.id }, data: { refunded: true } });
  await audit(req, 'estornar_pagamento', 'comanda', id, { forma: p.method, valor: p.amount }, manager);
  changed();
  res.json(orderView(await getOpenOrder(id)));
});

/** Fechar conta: calcula, registra pagamentos e encerra a comanda numa única transação */
billingRouter.post('/:id/close', async (req, res) => {
  const id = idParam(req);
  const d = parse(closeOrderSchema, req.body);
  const result = await prisma.$transaction(async (tx) => {
    const session = await requireOpenSession(tx);
    const o = await getOpenOrder(id, tx);
    if (o.items.some((i) => i.status === 'PENDING'))
      throw new HttpError(409, 'Há itens não enviados para produção. Envie ou remova antes de fechar.');
    if (!o.items.some((i) => i.status !== 'CANCELED')) throw new HttpError(409, 'Comanda sem itens — cancele em vez de fechar');
    const t = calcBill({
      items: billItems(o.items),
      serviceRate: d.serviceRate,
      discountType: d.discountType,
      discountValue: d.discountValue,
      couvert: d.couvert,
      people: o.people,
    });
    let manager;
    if (t.discount > 0) manager = await authorizeManager(d.auth);
    const already = paidSoFar(o);
    const settled = settlePayments(t.total - already, d.payments);
    if (settled.remaining > 0)
      throw new HttpError(400, `Faltam ${(settled.remaining / 100).toFixed(2).replace('.', ',')} para fechar a conta`);
    for (const p of settled.payments) await tx.payment.create({ data: { orderId: id, ...p, cashSessionId: session.id } });
    await tx.order.update({
      where: { id },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        serviceRate: d.serviceRate,
        discountType: d.discountType ?? null,
        discountValue: d.discountValue,
        couvert: d.couvert,
        subtotal: t.subtotal,
        total: t.total,
        cashSessionId: session.id,
      },
    });
    if (o.tableId) await tx.table.update({ where: { id: o.tableId }, data: { callingBill: false } });
    await tx.table.updateMany({ where: { mergedIntoId: o.tableId ?? -1 }, data: { mergedIntoId: null } });
    if (fiscalEnabled()) await tx.fiscalDocument.create({ data: { orderId: id } });
    await audit(req, 'fechar_conta', 'comanda', id, { total: t.total, formas: settled.payments.map((p) => p.method) }, undefined, tx);
    if (manager) await audit(req, 'desconto', 'comanda', id, { tipo: d.discountType, valor: t.discount }, manager, tx);
    if (o.serviceRate > 0 && d.serviceRate === 0) await audit(req, 'remover_taxa_servico', 'comanda', id, {}, undefined, tx);
    return { totals: t, change: settled.change };
  });
  changed();
  const o = await prisma.order.findUniqueOrThrow({ where: { id }, include: orderInclude });
  res.json({ ...result, order: orderView(o) });
});

/** Reabrir conta fechada (gerente): estorna pagamentos e volta para OPEN */
billingRouter.post('/:id/reopen', async (req, res) => {
  const id = idParam(req);
  const { reason, auth } = parse(z.object({ reason: z.string().trim().min(3, 'Informe o motivo'), auth: managerAuthSchema }), req.body);
  const manager = await authorizeManager(auth);
  const o = await prisma.order.findUnique({ where: { id } });
  if (!o) throw notFound('Comanda');
  if (o.status !== 'CLOSED') throw new HttpError(409, 'Só é possível reabrir contas fechadas');
  if (o.tableId && (await prisma.order.findFirst({ where: { tableId: o.tableId, status: 'OPEN' } })))
    throw new HttpError(409, 'A mesa já tem outra comanda aberta. Troque-a de mesa antes de reabrir.');
  await prisma.$transaction(async (tx) => {
    await tx.payment.updateMany({ where: { orderId: id, refunded: false }, data: { refunded: true } });
    await tx.order.update({ where: { id }, data: { status: 'OPEN', closedAt: null, cashSessionId: null } });
    await audit(req, 'reabrir_conta', 'comanda', id, { motivo: reason, total: o.total }, manager, tx);
  });
  changed();
  res.json(orderView(await getOpenOrder(id)));
});

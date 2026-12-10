import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  addItemSchema,
  cancelItemSchema,
  managerAuthSchema,
  openOrderSchema,
  type Addon,
  type ItemOption,
  type VariantGroup,
} from '@rota/shared';
import { prisma, type Tx } from '../db';
import { authorizeManager, requirePerm } from '../lib/auth';
import { HttpError, idParam, notFound, parse } from '../lib/http';
import { audit } from '../lib/audit';
import { emit } from '../lib/realtime';
import { getSettings } from '../lib/settings';
import { getOpenOrder, orderInclude, partialTotals } from '../services/orders';

export const ordersRouter = Router();
ordersRouter.use(requirePerm('comandas.lancar', 'comandas.fechar'));

export const ordersChanged = () => {
  emit('orders');
  emit('tables');
};
type FullOrder = Awaited<ReturnType<typeof getOpenOrder>>;
export const orderView = (o: FullOrder) => ({
  ...o,
  items: o.items.map(({ optionsJson, ...i }) => ({ ...i, options: JSON.parse(optionsJson) as ItemOption[] })),
  totals: partialTotals(o),
});

/** Resolve a mesa "principal" (se estiver junta com outra) */
async function masterTable(tableId: number, db: Tx = prisma) {
  const t = await db.table.findUnique({ where: { id: tableId } });
  if (!t) throw notFound('Mesa');
  return t.mergedIntoId ? (await db.table.findUnique({ where: { id: t.mergedIntoId } }))! : t;
}

ordersRouter.get('/', async (req, res) => {
  const mine = req.query.mine === '1';
  const orders = await prisma.order.findMany({
    where: { status: 'OPEN', ...(mine ? { waiterId: req.user!.id } : {}) },
    include: orderInclude,
    orderBy: { openedAt: 'asc' },
  });
  res.json(orders.map(orderView));
});

ordersRouter.get('/:id', async (req, res) => {
  const o = await prisma.order.findUnique({ where: { id: idParam(req) }, include: orderInclude });
  if (!o) throw notFound('Comanda');
  res.json(orderView(o));
});

ordersRouter.post('/', async (req, res) => {
  const d = parse(openOrderSchema, req.body);
  const s = await getSettings();
  const order = await prisma.$transaction(async (tx) => {
    let tableId: number | null = null;
    if (d.type === 'MESA') {
      const t = await masterTable(d.tableId!, tx);
      if (await tx.order.findFirst({ where: { tableId: t.id, status: 'OPEN' } }))
        throw new HttpError(409, `Mesa ${t.number} já está aberta`);
      tableId = t.id;
      await tx.table.update({ where: { id: t.id }, data: { callingBill: false } });
      await tx.reservation.updateMany({
        where: {
          tableId: t.id,
          status: 'CONFIRMED',
          date: { gte: new Date(Date.now() - 3 * 3600e3), lte: new Date(Date.now() + 2 * 3600e3) },
        },
        data: { status: 'SEATED' },
      });
    }
    return tx.order.create({
      data: {
        type: d.type,
        tableId,
        customerName: d.customerName || null,
        people: d.people,
        waiterId: req.user!.id,
        serviceRate: d.type === 'MESA' ? s.serviceRate : 0,
        couvert: s.couvertEnabled && d.type === 'MESA' ? s.couvert : 0,
      },
      include: orderInclude,
    });
  });
  await audit(req, 'abrir_comanda', 'comanda', order.id, { tipo: d.type, mesa: order.table?.number, pessoas: d.people });
  ordersChanged();
  emit('reservations');
  res.status(201).json(orderView(order));
});

ordersRouter.patch('/:id', async (req, res) => {
  const id = idParam(req);
  await getOpenOrder(id);
  const d = parse(
    z.object({ people: z.number().int().min(1).max(50).optional(), customerName: z.string().max(80).nullable().optional() }),
    req.body,
  );
  await prisma.order.update({ where: { id }, data: d });
  ordersChanged();
  res.json(orderView(await getOpenOrder(id)));
});

/** Preço final do item = preço base + variações + adicionais */
export function priceItem(
  p: { price: number; variantsJson: string; addonsJson: string; name: string },
  variants: Record<string, string>,
  addons: string[],
) {
  const groups = JSON.parse(p.variantsJson) as VariantGroup[];
  const available = JSON.parse(p.addonsJson) as Addon[];
  const options: ItemOption[] = [];
  for (const g of groups) {
    const choice = g.choices.find((c) => c.name === variants[g.name]);
    if (!choice) throw new HttpError(400, `Escolha "${g.name}" para ${p.name}`);
    options.push({ label: `${g.name}: ${choice.name}`, priceDelta: choice.priceDelta });
  }
  for (const a of addons) {
    const ad = available.find((x) => x.name === a);
    if (!ad) throw new HttpError(400, `Adicional inválido: ${a}`);
    options.push({ label: `+ ${ad.name}`, priceDelta: ad.price });
  }
  return { unitPrice: p.price + options.reduce((s, o) => s + o.priceDelta, 0), options };
}

ordersRouter.post('/:id/items', async (req, res) => {
  const id = idParam(req);
  await getOpenOrder(id);
  const d = parse(addItemSchema, req.body);
  const p = await prisma.product.findUnique({ where: { id: d.productId } });
  if (!p) throw notFound('Produto');
  if (!p.active) throw new HttpError(409, `${p.name} está pausado no momento`);
  if (p.trackStock && p.stock < d.qty) throw new HttpError(409, `Só restam ${p.stock} de ${p.name}`);
  const { unitPrice, options } = priceItem(p, d.variants, d.addons);
  await prisma.orderItem.create({
    data: {
      orderId: id,
      productId: p.id,
      sectorId: p.sectorId,
      name: p.name,
      unitPrice,
      qty: d.qty,
      notes: d.notes,
      optionsJson: JSON.stringify(options),
    },
  });
  ordersChanged();
  res.status(201).json(orderView(await getOpenOrder(id)));
});

/** Editar/remover item ainda não enviado */
ordersRouter.patch('/:id/items/:itemId', async (req, res) => {
  const id = idParam(req);
  const item = await prisma.orderItem.findFirst({ where: { id: idParam(req, 'itemId'), orderId: id } });
  if (!item) throw notFound('Item');
  if (item.status !== 'PENDING') throw new HttpError(409, 'Item já foi enviado — use cancelar');
  const d = parse(z.object({ qty: z.number().int().min(1).max(99).optional(), notes: z.string().max(200).optional() }), req.body);
  await prisma.orderItem.update({ where: { id: item.id }, data: d });
  ordersChanged();
  res.json(orderView(await getOpenOrder(id)));
});
ordersRouter.delete('/:id/items/:itemId', async (req, res) => {
  const id = idParam(req);
  const item = await prisma.orderItem.findFirst({ where: { id: idParam(req, 'itemId'), orderId: id } });
  if (!item) throw notFound('Item');
  if (item.status !== 'PENDING') throw new HttpError(409, 'Item já foi enviado — use cancelar (com senha do gerente)');
  await prisma.orderItem.delete({ where: { id: item.id } });
  ordersChanged();
  res.json(orderView(await getOpenOrder(id)));
});

/** Envia itens pendentes para produção: um pedido (ticket) por setor */
ordersRouter.post('/:id/send', async (req, res) => {
  const id = idParam(req);
  const order = await getOpenOrder(id);
  const pending = order.items.filter((i) => i.status === 'PENDING');
  if (!pending.length) throw new HttpError(400, 'Nada novo para enviar');
  const lowStock: string[] = [];
  const tickets = await prisma.$transaction(async (tx) => {
    const created = [];
    for (const sectorId of [...new Set(pending.map((i) => i.sectorId))]) {
      const t = await tx.ticket.create({ data: { orderId: id, sectorId } });
      await tx.orderItem.updateMany({
        where: { id: { in: pending.filter((i) => i.sectorId === sectorId).map((i) => i.id) } },
        data: { status: 'SENT', ticketId: t.id },
      });
      created.push(t);
    }
    for (const i of pending) {
      const p = await tx.product.findUniqueOrThrow({ where: { id: i.productId } });
      if (!p.trackStock) continue;
      if (p.stock < i.qty) throw new HttpError(409, `Estoque insuficiente de ${p.name} (restam ${p.stock})`);
      const u = await tx.product.update({ where: { id: p.id }, data: { stock: { decrement: i.qty } } });
      if (u.stock <= u.minStock) lowStock.push(`${u.name} (${u.stock})`);
    }
    return created;
  });
  await audit(req, 'enviar_producao', 'comanda', id, { itens: pending.length, setores: tickets.length });
  emit('kitchen', { new: tickets.map((t) => t.id) });
  if (lowStock.length) {
    emit('menu');
    emit('notify', { text: `⚠️ Estoque baixo: ${lowStock.join(', ')}`, kind: 'warning' });
  }
  ordersChanged();
  res.json({ tickets: tickets.map((t) => t.id), order: orderView(await getOpenOrder(id)) });
});

ordersRouter.post('/:id/items/:itemId/cancel', async (req, res) => {
  const id = idParam(req);
  const { reason, auth } = parse(cancelItemSchema, req.body);
  const manager = await authorizeManager(auth);
  const item = await prisma.orderItem.findFirst({ where: { id: idParam(req, 'itemId'), orderId: id } });
  if (!item) throw notFound('Item');
  if (item.status === 'CANCELED') throw new HttpError(409, 'Item já cancelado');
  await getOpenOrder(id);
  await prisma.$transaction(async (tx) => {
    await tx.orderItem.update({ where: { id: item.id }, data: { status: 'CANCELED', cancelReason: reason } });
    if (item.status === 'SENT') {
      const p = await tx.product.findUniqueOrThrow({ where: { id: item.productId } });
      if (p.trackStock) await tx.product.update({ where: { id: p.id }, data: { stock: { increment: item.qty } } });
    }
    await audit(
      req,
      'cancelar_item',
      'comanda',
      id,
      { item: item.name, qtd: item.qty, valor: item.unitPrice * item.qty, motivo: reason },
      manager,
      tx,
    );
  });
  emit('kitchen');
  ordersChanged();
  res.json(orderView(await getOpenOrder(id)));
});

/** Transferir itens para outra comanda aberta */
ordersRouter.post('/:id/transfer-items', async (req, res) => {
  const id = idParam(req);
  const { itemIds, targetOrderId } = parse(
    z.object({ itemIds: z.array(z.number().int()).min(1, 'Selecione os itens'), targetOrderId: z.number().int() }),
    req.body,
  );
  if (targetOrderId === id) throw new HttpError(400, 'Escolha outra comanda');
  await getOpenOrder(id);
  const target = await getOpenOrder(targetOrderId);
  const r = await prisma.orderItem.updateMany({
    where: { id: { in: itemIds }, orderId: id, status: { not: 'CANCELED' } },
    data: { orderId: targetOrderId },
  });
  await audit(req, 'transferir_itens', 'comanda', id, { para: targetOrderId, mesaDestino: target.table?.number, itens: r.count });
  ordersChanged();
  res.json(orderView(await getOpenOrder(id)));
});

/** Dividir comanda: itens selecionados vão para uma nova comanda avulsa (conta separada) */
ordersRouter.post('/:id/split', async (req, res) => {
  const id = idParam(req);
  const { itemIds, customerName } = parse(
    z.object({ itemIds: z.array(z.number().int()).min(1, 'Selecione os itens'), customerName: z.string().trim().min(1, 'Informe o nome') }),
    req.body,
  );
  const o = await getOpenOrder(id);
  const created = await prisma.$transaction(async (tx) => {
    const n = await tx.order.create({
      data: {
        type: o.type === 'MESA' ? 'BALCAO' : o.type,
        customerName: o.table ? `${customerName} (mesa ${o.table.number})` : customerName,
        people: 1,
        waiterId: o.waiterId,
        serviceRate: o.serviceRate,
        couvert: o.couvert,
      },
    });
    await tx.orderItem.updateMany({ where: { id: { in: itemIds }, orderId: id }, data: { orderId: n.id } });
    return n;
  });
  await audit(req, 'dividir_comanda', 'comanda', id, { nova: created.id, itens: itemIds.length });
  ordersChanged();
  res.status(201).json(orderView(await getOpenOrder(created.id)));
});

/** Trocar de mesa */
ordersRouter.post('/:id/move', async (req, res) => {
  const id = idParam(req);
  const { tableId } = parse(z.object({ tableId: z.number().int() }), req.body);
  const o = await getOpenOrder(id);
  const t = await masterTable(tableId);
  if (await prisma.order.findFirst({ where: { tableId: t.id, status: 'OPEN' } })) throw new HttpError(409, `Mesa ${t.number} está ocupada`);
  await prisma.order.update({ where: { id }, data: { tableId: t.id, type: 'MESA' } });
  if (o.tableId) await prisma.table.update({ where: { id: o.tableId }, data: { callingBill: false } });
  await audit(req, 'trocar_mesa', 'comanda', id, { de: o.table?.number, para: t.number });
  ordersChanged();
  res.json(orderView(await getOpenOrder(id)));
});

/** Transferir para outro garçom */
ordersRouter.post('/:id/waiter', async (req, res) => {
  const id = idParam(req);
  const { waiterId } = parse(z.object({ waiterId: z.number().int() }), req.body);
  const o = await getOpenOrder(id);
  const w = await prisma.user.findUnique({ where: { id: waiterId } });
  if (!w || !w.active || w.role !== 'GARCOM') throw new HttpError(400, 'Garçom inválido');
  await prisma.order.update({ where: { id }, data: { waiterId } });
  await audit(req, 'transferir_garcom', 'comanda', id, { de: o.waiter.name, para: w.name });
  emit('notify', { text: `Mesa/comanda #${id} transferida para ${w.name}` });
  ordersChanged();
  res.json(orderView(await getOpenOrder(id)));
});

/** Cancelar comanda inteira (gerente) */
ordersRouter.post('/:id/cancel', async (req: Request, res) => {
  const id = idParam(req);
  const { reason, auth } = parse(
    z.object({ reason: z.string().trim().min(3, 'Informe o motivo'), auth: managerAuthSchema.optional() }),
    req.body,
  );
  const o = await getOpenOrder(id);
  const hasSent = o.items.some((i) => i.status === 'SENT');
  // comanda sem nada enviado (aberta por engano) pode ser cancelada sem senha
  const manager = hasSent ? await authorizeManager(auth) : undefined;
  await prisma.$transaction(async (tx) => {
    await tx.orderItem.updateMany({
      where: { orderId: id, status: { not: 'CANCELED' } },
      data: { status: 'CANCELED', cancelReason: reason },
    });
    await tx.order.update({ where: { id }, data: { status: 'CANCELED', closedAt: new Date() } });
    if (o.tableId) await tx.table.update({ where: { id: o.tableId }, data: { callingBill: false } });
    await audit(req, 'cancelar_comanda', 'comanda', id, { motivo: reason, mesa: o.table?.number }, manager, tx);
  });
  emit('kitchen');
  ordersChanged();
  res.json({ ok: true });
});

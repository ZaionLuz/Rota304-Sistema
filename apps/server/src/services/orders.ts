import { calcBill, type TableStatus } from '@rota/shared';
import { prisma, type Tx } from '../db';
import { HttpError, notFound } from '../lib/http';

export const orderInclude = {
  items: { orderBy: { id: 'asc' as const } },
  tickets: { select: { id: true, status: true, sectorId: true, createdAt: true, readyAt: true } },
  waiter: { select: { id: true, name: true } },
  table: { select: { id: true, number: true } },
  payments: true,
};

type ItemLike = { unitPrice: number; qty: number; status: string };
export const billItems = (items: ItemLike[]) => items.map((i) => ({ ...i, canceled: i.status === 'CANCELED' }));

/** Total parcial exibido no mapa/comanda: itens + taxa padrão da comanda */
export function partialTotals(o: {
  items: ItemLike[];
  serviceRate: number;
  discountType: string | null;
  discountValue: number;
  couvert: number;
  people: number;
}) {
  return calcBill({
    items: billItems(o.items),
    serviceRate: o.serviceRate,
    discountType: o.discountType as 'VALUE' | 'PERCENT' | null,
    discountValue: o.discountValue,
    couvert: o.couvert,
    people: o.people,
  });
}

export async function getOpenOrder(id: number, db: Tx = prisma) {
  const o = await db.order.findUnique({ where: { id }, include: orderInclude });
  if (!o) throw notFound('Comanda');
  if (o.status !== 'OPEN') throw new HttpError(409, 'Esta comanda já foi fechada');
  return o;
}

export function tableStatus(
  o: { items: { status: string }[]; tickets: { status: string }[] } | null,
  callingBill: boolean,
  reserved: boolean,
): TableStatus {
  if (o) {
    if (callingBill) return 'CONTA';
    if (o.tickets.some((t) => t.status === 'READY')) return 'PRONTO';
    const active = o.items.filter((i) => i.status !== 'CANCELED');
    if (!active.length || active.some((i) => i.status === 'PENDING')) return 'AGUARDANDO';
    return 'OCUPADA';
  }
  return reserved ? 'RESERVADA' : 'LIVRE';
}

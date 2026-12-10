import { PAYMENT_METHODS, type PaymentMethod } from '@rota/shared';
import { prisma, type Tx } from '../db';
import { HttpError } from '../lib/http';

export async function currentSession(db: Tx = prisma) {
  return db.cashSession.findFirst({ where: { closedAt: null }, orderBy: { openedAt: 'desc' } });
}
export async function requireOpenSession(db: Tx = prisma) {
  const s = await currentSession(db);
  if (!s) throw new HttpError(409, 'O caixa está fechado. Abra o caixa antes de receber pagamentos.');
  return s;
}

/** Resumo do caixa: entradas por forma de pagamento e valor esperado na gaveta */
export async function sessionSummary(sessionId: number, db: Tx = prisma) {
  const s = await db.cashSession.findUniqueOrThrow({ where: { id: sessionId }, include: { movements: { orderBy: { createdAt: 'asc' } } } });
  const payments = await db.payment.findMany({ where: { cashSessionId: sessionId, refunded: false } });
  const byMethod = Object.fromEntries(PAYMENT_METHODS.map((m) => [m, 0])) as Record<PaymentMethod, number>;
  for (const p of payments) byMethod[p.method as PaymentMethod] += p.amount;
  const supr = s.movements.filter((m) => m.type === 'SUPRIMENTO').reduce((a, m) => a + m.amount, 0);
  const sang = s.movements.filter((m) => m.type === 'SANGRIA').reduce((a, m) => a + m.amount, 0);
  const expected = { ...byMethod, DINHEIRO: s.openingAmount + byMethod.DINHEIRO + supr - sang };
  const orders = await db.order.count({ where: { cashSessionId: sessionId, status: 'CLOSED' } });
  const counted = s.countedJson ? (JSON.parse(s.countedJson) as Record<PaymentMethod, number>) : null;
  const diff = counted ? Object.fromEntries(PAYMENT_METHODS.map((m) => [m, (counted[m] ?? 0) - expected[m]])) : null;
  return {
    session: { ...s, countedJson: undefined, expectedJson: undefined },
    byMethod,
    suprimentos: supr,
    sangrias: sang,
    expected,
    counted,
    diff,
    totalSales: Object.values(byMethod).reduce((a, b) => a + b, 0),
    orders,
  };
}

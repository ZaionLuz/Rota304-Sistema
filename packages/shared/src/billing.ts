import { applyRate } from './money';
import type { PaymentMethod } from './domain';

export interface BillItem {
  id?: number;
  unitPrice: number;
  qty: number;
  canceled?: boolean;
}
export interface BillInput {
  items: BillItem[];
  serviceRate: number; // bp; 0 = sem taxa
  discountType?: 'VALUE' | 'PERCENT' | null;
  discountValue?: number; // centavos ou bp
  couvert?: number; // por pessoa
  people?: number;
}
export interface BillTotals {
  subtotal: number;
  discount: number;
  service: number;
  couvert: number;
  total: number;
}

export const itemTotal = (i: BillItem) => (i.canceled ? 0 : i.unitPrice * i.qty);

/**
 * Regra (padrão no Brasil): desconto aplica sobre o subtotal de itens;
 * taxa de serviço incide sobre o subtotal já com desconto; couvert não sofre taxa.
 */
export function calcBill(b: BillInput): BillTotals {
  const subtotal = b.items.reduce((s, i) => s + itemTotal(i), 0);
  let discount = 0;
  if (b.discountType === 'VALUE') discount = b.discountValue ?? 0;
  if (b.discountType === 'PERCENT') discount = applyRate(subtotal, b.discountValue ?? 0);
  discount = Math.max(0, Math.min(discount, subtotal));
  const base = subtotal - discount;
  const service = applyRate(base, b.serviceRate);
  const couvert = (b.couvert ?? 0) * Math.max(0, b.people ?? 0);
  return { subtotal, discount, service, couvert, total: base + service + couvert };
}

/** Divide igualmente; centavos de sobra vão para as primeiras partes. */
export function splitEqually(total: number, parts: number): number[] {
  if (parts < 1) throw new Error('Número de partes inválido');
  const base = Math.floor(total / parts);
  const rest = total - base * parts;
  return Array.from({ length: parts }, (_, i) => base + (i < rest ? 1 : 0));
}

/**
 * Divide por itens: cada pessoa paga os itens atribuídos; itens compartilhados
 * (atribuídos a várias pessoas) são rateados. Desconto, taxa e couvert são
 * distribuídos proporcionalmente ao consumo de cada um.
 * assignments: itemId -> índices das pessoas.
 */
export function splitByItems(
  bill: BillInput & { items: Required<Pick<BillItem, 'id'>>[] & BillItem[] },
  people: number,
  assignments: Record<number, number[]>,
): number[] {
  const totals = calcBill(bill);
  const consumption = Array(people).fill(0) as number[];
  for (const it of bill.items) {
    const who = assignments[it.id!]?.filter((p) => p >= 0 && p < people) ?? [];
    if (!who.length) throw new Error(`Item ${it.id} não foi atribuído a ninguém`);
    splitEqually(itemTotal(it), who.length).forEach((v, k) => (consumption[who[k]] += v));
  }
  return distribute(totals.total, consumption);
}

/** Distribui `total` proporcionalmente aos pesos, somando exatamente `total`. */
export function distribute(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) return splitEqually(total, weights.length);
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.floor);
  let rest = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; rest > 0; k = (k + 1) % order.length, rest--) out[order[k][1]]++;
  return out;
}

export interface PaymentInput {
  method: PaymentMethod;
  amount: number;
  received?: number;
}
export interface PaymentResult {
  method: PaymentMethod;
  amount: number;
  received: number;
  change: number;
}

/**
 * Valida pagamentos: só dinheiro pode exceder (gera troco). Retorna troco e falta.
 */
export function settlePayments(total: number, payments: PaymentInput[]) {
  const results: PaymentResult[] = payments.map((p) => {
    if (p.amount <= 0) throw new Error('Valor de pagamento deve ser positivo');
    if (p.method === 'DINHEIRO') {
      const received = p.received ?? p.amount;
      if (received < p.amount) throw new Error('Valor recebido menor que o valor pago');
      return { method: p.method, amount: p.amount, received, change: received - p.amount };
    }
    return { method: p.method, amount: p.amount, received: p.amount, change: 0 };
  });
  const paid = results.reduce((s, p) => s + p.amount, 0);
  if (paid > total) throw new Error('Pagamentos excedem o total da conta');
  return { payments: results, paid, remaining: total - paid, change: results.reduce((s, p) => s + p.change, 0) };
}

export const calcChange = (due: number, received: number) => Math.max(0, received - due);

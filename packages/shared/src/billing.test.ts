import { describe, expect, it } from 'vitest';
import { calcBill, calcChange, distribute, settlePayments, splitByItems, splitEqually } from './billing';
import { parseBRL, formatBRL } from './money';
import { pixPayload, crc16 } from './pix';

const items = [
  { id: 1, unitPrice: 4590, qty: 2 }, // 91,80
  { id: 2, unitPrice: 800, qty: 3 }, // 24,00
  { id: 3, unitPrice: 1000, qty: 1, canceled: true },
];

describe('calcBill', () => {
  it('soma itens ignorando cancelados e aplica 10% de serviço', () => {
    const t = calcBill({ items, serviceRate: 1000 });
    expect(t.subtotal).toBe(11580);
    expect(t.service).toBe(1158);
    expect(t.total).toBe(12738);
  });
  it('sem taxa de serviço', () => {
    expect(calcBill({ items, serviceRate: 0 }).total).toBe(11580);
  });
  it('desconto em R$ antes da taxa', () => {
    const t = calcBill({ items, serviceRate: 1000, discountType: 'VALUE', discountValue: 1580 });
    expect(t.discount).toBe(1580);
    expect(t.service).toBe(1000);
    expect(t.total).toBe(11000);
  });
  it('desconto percentual', () => {
    const t = calcBill({ items, serviceRate: 0, discountType: 'PERCENT', discountValue: 1000 });
    expect(t.discount).toBe(1158);
  });
  it('desconto não ultrapassa o subtotal', () => {
    const t = calcBill({ items, serviceRate: 1000, discountType: 'VALUE', discountValue: 999999 });
    expect(t.total).toBe(0);
  });
  it('couvert por pessoa sem taxa de serviço', () => {
    const t = calcBill({ items: [{ unitPrice: 1000, qty: 1 }], serviceRate: 1000, couvert: 500, people: 3 });
    expect(t.couvert).toBe(1500);
    expect(t.total).toBe(1000 + 100 + 1500);
  });
});

describe('divisão', () => {
  it('igualmente, sobra de centavos nas primeiras partes', () => {
    expect(splitEqually(1000, 3)).toEqual([334, 333, 333]);
    expect(splitEqually(1000, 3).reduce((a, b) => a + b)).toBe(1000);
  });
  it('rejeita partes inválidas', () => expect(() => splitEqually(100, 0)).toThrow());
  it('distribute soma exata', () => {
    const d = distribute(1001, [1, 1, 1]);
    expect(d.reduce((a, b) => a + b)).toBe(1001);
  });
  it('por itens com item compartilhado e taxa', () => {
    const bill = {
      items: [
        { id: 1, unitPrice: 6000, qty: 1 },
        { id: 2, unitPrice: 2000, qty: 1 },
      ],
      serviceRate: 1000,
    };
    // pessoa 0: item1; item2 dividido entre 0 e 1
    const parts = splitByItems(bill, 2, { 1: [0], 2: [0, 1] });
    expect(parts).toEqual([7700, 1100]);
    expect(parts[0] + parts[1]).toBe(8800);
  });
  it('por itens exige atribuição', () => {
    expect(() => splitByItems({ items: [{ id: 1, unitPrice: 100, qty: 1 }], serviceRate: 0 }, 2, {})).toThrow();
  });
});

describe('pagamentos e troco', () => {
  it('troco em dinheiro', () => {
    const r = settlePayments(8750, [{ method: 'DINHEIRO', amount: 8750, received: 10000 }]);
    expect(r.change).toBe(1250);
    expect(r.remaining).toBe(0);
  });
  it('múltiplas formas e falta', () => {
    const r = settlePayments(10000, [
      { method: 'PIX', amount: 3000 },
      { method: 'CREDITO', amount: 5000 },
    ]);
    expect(r.remaining).toBe(2000);
  });
  it('não aceita pagamento acima do total', () => {
    expect(() => settlePayments(1000, [{ method: 'CREDITO', amount: 1500 }])).toThrow();
  });
  it('recebido menor que o pago é erro', () => {
    expect(() => settlePayments(1000, [{ method: 'DINHEIRO', amount: 1000, received: 500 }])).toThrow();
  });
  it('calcChange', () => expect(calcChange(1990, 5000)).toBe(3010));
});

describe('moeda e PIX', () => {
  it('parseBRL', () => {
    expect(parseBRL('12,50')).toBe(1250);
    expect(parseBRL('1.234,56')).toBe(123456);
    expect(parseBRL('R$ 7')).toBe(700);
  });
  it('formatBRL', () => expect(formatBRL(123456).replace(/\s/g, ' ')).toMatch(/1\.234,56/));
  it('crc16 conhecido', () => expect(crc16('123456789')).toBe('29B1'));
  it('payload PIX termina com CRC válido', () => {
    const p = pixPayload({ key: 'a@b.com', name: 'Rota 304', city: 'Aracati', amountCents: 1050 });
    expect(p).toContain('540510.50');
    expect(crc16(p.slice(0, -4))).toBe(p.slice(-4));
  });
});

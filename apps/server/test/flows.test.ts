import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/db';
import { hash } from '../src/lib/auth';

const app = createApp();
const J = (t: string) => ({ Authorization: `Bearer ${t}` });
let owner = '',
  waiter = '',
  cashier = '',
  cook = '',
  manager = '';
const MANAGER = { username: 'gerente', password: 'gerente123' };

beforeAll(async () => {
  const dono = await prisma.user.findFirstOrThrow({ where: { name: 'Guilherme' } });
  owner = (await request(app).post('/api/auth/pin').send({ userId: dono.id, pin: '1234' })).body.token;
  const g = await prisma.user.create({ data: { name: 'Garçom Teste', role: 'GARCOM', pinHash: hash('5555') } });
  waiter = (await request(app).post('/api/auth/pin').send({ userId: g.id, pin: '5555' })).body.token;
  cashier = (await request(app).post('/api/auth/login').send({ username: 'caixa', password: 'caixa123' })).body.token;
  cook = (await request(app).post('/api/auth/login').send({ username: 'cozinha', password: 'cozinha123' })).body.token;
  manager = (await request(app).post('/api/auth/login').send(MANAGER)).body.token;
  expect(owner && waiter && cashier && cook && manager).toBeTruthy();
});

const product = (name: string) => prisma.product.findFirstOrThrow({ where: { name } });
const tableId = async (n: number) => (await prisma.table.findUniqueOrThrow({ where: { number: n } })).id;

describe('autenticação e perfis', () => {
  it('dono (Guilherme) entra por PIN com acesso total', async () => {
    expect((await request(app).get('/api/reports').set(J(owner))).status).toBe(200);
    expect((await request(app).get('/api/users').set(J(owner))).status).toBe(200);
  });
  it('PIN errado é recusado', async () => {
    const r = await request(app).post('/api/auth/pin').send({ userId: 1, pin: '0000' });
    expect(r.status).toBe(401);
  });
  it('garçom não acessa relatórios nem cardápio (edição)', async () => {
    expect((await request(app).get('/api/reports').set(J(waiter))).status).toBe(403);
    expect((await request(app).post('/api/menu/categories').set(J(waiter)).send({ name: 'X' })).status).toBe(403);
  });
  it('cozinha não abre comanda', async () => {
    expect((await request(app).post('/api/orders').set(J(cook)).send({ type: 'BALCAO', customerName: 'a' })).status).toBe(403);
  });
});

describe('fluxo completo: abrir mesa → lançar → enviar → cozinha → fechar', () => {
  let orderId = 0;
  it('abre mesa e impede abrir a mesma mesa duas vezes', async () => {
    const r = await request(app)
      .post('/api/orders')
      .set(J(waiter))
      .send({ type: 'MESA', tableId: await tableId(1), people: 2 });
    expect(r.status).toBe(201);
    orderId = r.body.id;
    const dup = await request(app)
      .post('/api/orders')
      .set(J(waiter))
      .send({ type: 'MESA', tableId: await tableId(1), people: 2 });
    expect(dup.status).toBe(409);
  });
  it('exige variação obrigatória e calcula preço com adicionais', async () => {
    const picanha = await product('Picanha (400g)');
    expect((await request(app).post(`/api/orders/${orderId}/items`).set(J(waiter)).send({ productId: picanha.id, qty: 1 })).status).toBe(
      400,
    );
    await request(app)
      .post(`/api/orders/${orderId}/items`)
      .set(J(waiter))
      .send({ productId: picanha.id, qty: 1, variants: { Ponto: 'Ao ponto' }, notes: 'sem sal' })
      .expect(201);
    const tapioca = await product('Tapioca de queijo coalho');
    const r = await request(app)
      .post(`/api/orders/${orderId}/items`)
      .set(J(waiter))
      .send({ productId: tapioca.id, qty: 2, addons: ['Ovo'] })
      .expect(201);
    expect(r.body.totals.subtotal).toBe(8900 + 2 * 1500);
  });
  it('não fecha com itens não enviados', async () => {
    await request(app).post('/api/cash/open').set(J(cashier)).send({ openingAmount: 10000 }).expect(201);
    const r = await request(app)
      .post(`/api/billing/${orderId}/close`)
      .set(J(cashier))
      .send({ serviceRate: 1000, payments: [{ method: 'PIX', amount: 1 }] });
    expect(r.status).toBe(409);
  });
  it('envia para produção (um pedido por setor) e baixa estoque', async () => {
    const pudim = await product('Pudim de leite');
    await request(app).post(`/api/orders/${orderId}/items`).set(J(waiter)).send({ productId: pudim.id, qty: 1 }).expect(201);
    const r = await request(app).post(`/api/orders/${orderId}/send`).set(J(waiter)).expect(200);
    expect(r.body.tickets).toHaveLength(2); // cozinha + sobremesas
    expect((await product('Pudim de leite')).stock).toBe(pudim.stock - 1);
  });
  it('cozinha avança status e mesa fica "pedido pronto"', async () => {
    const list = (await request(app).get('/api/kitchen').set(J(cook)).expect(200)).body;
    const mine = list.filter((t: { order: { id: number } }) => t.order.id === orderId);
    expect((await request(app).patch(`/api/kitchen/${mine[0].id}`).set(J(cook)).send({ status: 'DELIVERED' })).status).toBe(409);
    await request(app).patch(`/api/kitchen/${mine[0].id}`).set(J(cook)).send({ status: 'PREPARING' }).expect(200);
    await request(app).patch(`/api/kitchen/${mine[0].id}`).set(J(cook)).send({ status: 'READY' }).expect(200);
    const tables = (await request(app).get('/api/tables').set(J(waiter))).body.tables;
    expect(tables.find((t: { number: number }) => t.number === 1).status).toBe('PRONTO');
  });
  it('cancelar item exige senha de gerente e vai para a auditoria', async () => {
    const o = (await request(app).get(`/api/orders/${orderId}`).set(J(waiter))).body;
    const pudim = o.items.find((i: { name: string }) => i.name === 'Pudim de leite');
    expect(
      (
        await request(app)
          .post(`/api/orders/${orderId}/items/${pudim.id}/cancel`)
          .set(J(waiter))
          .send({ reason: 'desistiu', auth: { username: 'gerente', password: 'x' } })
      ).status,
    ).toBe(403);
    await request(app)
      .post(`/api/orders/${orderId}/items/${pudim.id}/cancel`)
      .set(J(waiter))
      .send({ reason: 'desistiu', auth: MANAGER })
      .expect(200);
    const log = await prisma.auditLog.findFirst({ where: { action: 'cancelar_item', entityId: orderId } });
    expect(log?.authorizedBy).toContain('Gerente');
  });
  it('desconto sem gerente é recusado; fecha com pagamentos múltiplos e troco', async () => {
    // subtotal 119,00 (pudim cancelado); 10% => 130,90
    const noAuth = await request(app)
      .post(`/api/billing/${orderId}/close`)
      .set(J(cashier))
      .send({ serviceRate: 1000, discountType: 'VALUE', discountValue: 1000, payments: [{ method: 'PIX', amount: 11990 }] });
    expect(noAuth.status).toBe(403);
    const short = await request(app)
      .post(`/api/billing/${orderId}/close`)
      .set(J(cashier))
      .send({ serviceRate: 1000, payments: [{ method: 'PIX', amount: 5000 }] });
    expect(short.status).toBe(400);
    const r = await request(app)
      .post(`/api/billing/${orderId}/close`)
      .set(J(cashier))
      .send({
        serviceRate: 1000,
        payments: [
          { method: 'CREDITO', amount: 8090 },
          { method: 'DINHEIRO', amount: 5000, received: 10000 },
        ],
      })
      .expect(200);
    expect(r.body.totals.total).toBe(13090);
    expect(r.body.change).toBe(5000);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('CLOSED');
  });
  it('caixa confere dinheiro esperado e reabrir exige gerente', async () => {
    const cash = (await request(app).get('/api/cash/current').set(J(cashier))).body;
    expect(cash.expected.DINHEIRO).toBe(10000 + 5000);
    expect(cash.byMethod.CREDITO).toBe(8090);
    expect(
      (
        await request(app)
          .post(`/api/billing/${orderId}/reopen`)
          .set(J(cashier))
          .send({ reason: 'erro', auth: { username: 'caixa', password: 'caixa123' } })
      ).status,
    ).toBe(403);
    await request(app).post(`/api/billing/${orderId}/reopen`).set(J(cashier)).send({ reason: 'cobrou errado', auth: MANAGER }).expect(200);
    const after = (await request(app).get('/api/cash/current').set(J(cashier))).body;
    expect(after.byMethod.CREDITO).toBe(0); // pagamentos estornados
  });
});

describe('mesas e comandas', () => {
  it('juntar mesas unifica comandas e separar desfaz', async () => {
    const a = (
      await request(app)
        .post('/api/orders')
        .set(J(waiter))
        .send({ type: 'MESA', tableId: await tableId(4), people: 2 })
    ).body.id;
    const b = (
      await request(app)
        .post('/api/orders')
        .set(J(waiter))
        .send({ type: 'MESA', tableId: await tableId(5), people: 3 })
    ).body.id;
    const cafe = await product('Café coado');
    await request(app).post(`/api/orders/${b}/items`).set(J(waiter)).send({ productId: cafe.id, qty: 1 }).expect(201);
    await request(app)
      .post(`/api/tables/${await tableId(4)}/merge`)
      .set(J(waiter))
      .send({ tableIds: [await tableId(5)] })
      .expect(200);
    const merged = (await request(app).get(`/api/orders/${a}`).set(J(waiter))).body;
    expect(merged.people).toBe(5);
    expect(merged.items).toHaveLength(1);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: b } })).status).toBe('MERGED');
    await request(app)
      .post(`/api/tables/${await tableId(4)}/split`)
      .set(J(waiter))
      .expect(200);
    expect((await prisma.table.findUniqueOrThrow({ where: { number: 5 } })).mergedIntoId).toBeNull();
  });
  it('trocar de mesa só para mesa livre', async () => {
    const o = (
      await request(app)
        .post('/api/orders')
        .set(J(waiter))
        .send({ type: 'MESA', tableId: await tableId(6), people: 1 })
    ).body.id;
    expect(
      (
        await request(app)
          .post(`/api/orders/${o}/move`)
          .set(J(waiter))
          .send({ tableId: await tableId(4) })
      ).status,
    ).toBe(409);
    const r = await request(app)
      .post(`/api/orders/${o}/move`)
      .set(J(waiter))
      .send({ tableId: await tableId(7) })
      .expect(200);
    expect(r.body.table.number).toBe(7);
  });
  it('dividir comanda cria nova conta com os itens selecionados', async () => {
    const o = (await request(app).post('/api/orders').set(J(waiter)).send({ type: 'BALCAO', customerName: 'Zé', people: 2 })).body.id;
    const cafe = await product('Café coado');
    const r = await request(app).post(`/api/orders/${o}/items`).set(J(waiter)).send({ productId: cafe.id, qty: 2 });
    const itemId = r.body.items[0].id;
    const n = await request(app)
      .post(`/api/orders/${o}/split`)
      .set(J(waiter))
      .send({ itemIds: [itemId], customerName: 'Tião' })
      .expect(201);
    expect(n.body.items).toHaveLength(1);
    expect((await request(app).get(`/api/orders/${o}`).set(J(waiter))).body.items).toHaveLength(0);
  });
});

describe('cardápio e reservas', () => {
  it('produto pausado não pode ser lançado', async () => {
    const p = await product('Cocada de forno');
    await request(app).patch(`/api/menu/products/${p.id}/active`).set(J(manager)).send({ active: false }).expect(200);
    const o = (await request(app).post('/api/orders').set(J(waiter)).send({ type: 'RETIRADA', customerName: 'Ana' })).body.id;
    expect((await request(app).post(`/api/orders/${o}/items`).set(J(waiter)).send({ productId: p.id, qty: 1 })).status).toBe(409);
  });
  it('CSV exporta e reimporta atualizando', async () => {
    const csv = (await request(app).get('/api/menu/export.csv').set(J(manager))).text;
    const r = await request(app).post('/api/menu/import').set(J(manager)).send({ csv }).expect(200);
    expect(r.body.updated).toBeGreaterThanOrEqual(40);
    expect(r.body.errors).toEqual([]);
  });
  it('reserva conflitante na mesma mesa é recusada', async () => {
    const date = new Date(Date.now() + 5 * 86400e3).toISOString();
    const body = { name: 'Fulano', phone: '(88) 99999-0000', people: 2, date, tableId: await tableId(10) };
    await request(app).post('/api/reservations').set(J(waiter)).send(body).expect(201);
    expect(
      (
        await request(app)
          .post('/api/reservations')
          .set(J(waiter))
          .send({ ...body, name: 'Outro' })
      ).status,
    ).toBe(409);
  });
  it('relatório retorna indicadores do período', async () => {
    const r = (await request(app).get('/api/reports').set(J(manager)).expect(200)).body;
    expect(r.kpis.orders).toBeGreaterThan(100);
    expect(r.topProducts.length).toBeGreaterThan(0);
  });
});

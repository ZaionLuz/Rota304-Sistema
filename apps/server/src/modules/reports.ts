import { Router, type Request } from 'express';
import PDFDocument from 'pdfkit';
import { formatBRL, PAYMENT_LABEL, type PaymentMethod } from '@rota/shared';
import { prisma } from '../db';
import { requirePerm } from '../lib/auth';
import { toCSV } from '../lib/csv';

export const reportsRouter = Router();
reportsRouter.use(requirePerm('relatorios.ver'));

const dayKey = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
function range(req: Request) {
  const to = req.query.to ? new Date(String(req.query.to) + 'T23:59:59.999') : new Date();
  const from = req.query.from ? new Date(String(req.query.from) + 'T00:00:00') : new Date(to.getTime() - 29 * 86400e3);
  from.setHours(0, 0, 0, 0);
  const group = (['day', 'week', 'month'].includes(String(req.query.group)) ? req.query.group : 'day') as 'day' | 'week' | 'month';
  return { from, to, group };
}
function bucket(d: Date, g: 'day' | 'week' | 'month') {
  if (g === 'month') return dayKey(d).slice(0, 7);
  if (g === 'week') {
    const x = new Date(d);
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return dayKey(x);
  }
  return dayKey(d);
}
const sortDesc = <T extends { revenue: number }>(a: T[]) => a.sort((x, y) => y.revenue - x.revenue);

export async function buildReport(from: Date, to: Date, group: 'day' | 'week' | 'month') {
  const orders = await prisma.order.findMany({
    where: { status: 'CLOSED', closedAt: { gte: from, lte: to } },
    include: {
      items: { include: { product: { include: { category: true } } } },
      payments: true,
      waiter: true,
      tickets: { include: { sector: true } },
    },
  });
  const revenue = orders.reduce((s, o) => s + o.total, 0);
  const people = orders.reduce((s, o) => s + o.people, 0);
  const service = orders.reduce(
    (s, o) =>
      s +
      Math.round(
        ((o.subtotal - (o.discountType === 'VALUE' ? o.discountValue : Math.round((o.subtotal * o.discountValue) / 10000))) *
          o.serviceRate) /
          10000,
      ),
    0,
  );

  const series = new Map<string, { label: string; revenue: number; orders: number }>();
  const products = new Map<string, { name: string; qty: number; revenue: number }>();
  const cats = new Map<string, { name: string; revenue: number; qty: number }>();
  const waiters = new Map<string, { name: string; revenue: number; orders: number }>();
  const pays = new Map<string, { method: string; revenue: number; count: number }>();
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: `${String(h).padStart(2, '0')}h`, orders: 0, revenue: 0 }));
  const prep = new Map<string, { sector: string; total: number; n: number }>();
  const tables = new Map<number, number>();
  let occupancy = 0,
    occN = 0;

  for (const o of orders) {
    const k = bucket(o.closedAt!, group);
    const s = series.get(k) ?? { label: k, revenue: 0, orders: 0 };
    s.revenue += o.total;
    s.orders++;
    series.set(k, s);
    const w = waiters.get(o.waiter.name) ?? { name: o.waiter.name, revenue: 0, orders: 0 };
    w.revenue += o.total;
    w.orders++;
    waiters.set(o.waiter.name, w);
    hours[o.openedAt.getHours()].orders++;
    hours[o.openedAt.getHours()].revenue += o.total;
    for (const p of o.payments.filter((x) => !x.refunded)) {
      const m = pays.get(p.method) ?? { method: PAYMENT_LABEL[p.method as PaymentMethod] ?? p.method, revenue: 0, count: 0 };
      m.revenue += p.amount;
      m.count++;
      pays.set(p.method, m);
    }
    for (const i of o.items.filter((x) => x.status !== 'CANCELED')) {
      const p = products.get(i.name) ?? { name: i.name, qty: 0, revenue: 0 };
      p.qty += i.qty;
      p.revenue += i.qty * i.unitPrice;
      products.set(i.name, p);
      const c = cats.get(i.product.category.name) ?? { name: i.product.category.name, revenue: 0, qty: 0 };
      c.revenue += i.qty * i.unitPrice;
      c.qty += i.qty;
      cats.set(c.name, c);
    }
    for (const t of o.tickets)
      if (t.readyAt) {
        const p = prep.get(t.sector.name) ?? { sector: t.sector.name, total: 0, n: 0 };
        p.total += (t.readyAt.getTime() - t.createdAt.getTime()) / 60000;
        p.n++;
        prep.set(t.sector.name, p);
      }
    if (o.tableId) {
      tables.set(o.tableId, (tables.get(o.tableId) ?? 0) + 1);
      occupancy += (o.closedAt!.getTime() - o.openedAt.getTime()) / 60000;
      occN++;
    }
  }
  const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86400e3));
  const tableCount = await prisma.table.count();
  const audits = await prisma.auditLog.findMany({
    where: {
      action: { in: ['cancelar_item', 'cancelar_comanda', 'desconto', 'reabrir_conta', 'estornar_pagamento'] },
      createdAt: { gte: from, lte: to },
    },
    orderBy: { createdAt: 'desc' },
    take: 300,
  });
  const canceledItems = await prisma.orderItem.findMany({ where: { status: 'CANCELED', order: { closedAt: { gte: from, lte: to } } } });

  return {
    period: { from, to, group },
    kpis: {
      revenue,
      orders: orders.length,
      avgTicket: orders.length ? Math.round(revenue / orders.length) : 0,
      people,
      avgPerPerson: people ? Math.round(revenue / people) : 0,
      service,
      discounts: orders.reduce(
        (s, o) =>
          s +
          (o.discountType === 'VALUE'
            ? o.discountValue
            : o.discountType === 'PERCENT'
              ? Math.round((o.subtotal * o.discountValue) / 10000)
              : 0),
        0,
      ),
      canceledValue: canceledItems.reduce((s, i) => s + i.qty * i.unitPrice, 0),
      canceledCount: canceledItems.length,
      avgPrep: (() => {
        const a = [...prep.values()];
        const n = a.reduce((s, p) => s + p.n, 0);
        return n ? Math.round(a.reduce((s, p) => s + p.total, 0) / n) : 0;
      })(),
      turnover: Math.round(([...tables.values()].reduce((a, b) => a + b, 0) / tableCount / days) * 10) / 10,
      avgOccupancy: occN ? Math.round(occupancy / occN) : 0,
    },
    series: [...series.values()].sort((a, b) => a.label.localeCompare(b.label)),
    topProducts: sortDesc([...products.values()]).slice(0, 15),
    byCategory: sortDesc([...cats.values()]),
    byWaiter: sortDesc([...waiters.values()]),
    byPayment: sortDesc([...pays.values()]),
    peakHours: hours.filter((h) => h.orders > 0),
    prepTime: [...prep.values()].map((p) => ({ sector: p.sector, minutes: Math.round(p.total / p.n) })),
    events: audits.map((a) => ({
      date: a.createdAt,
      action: a.action,
      user: a.userName,
      authorizedBy: a.authorizedBy,
      details: a.details,
      orderId: a.entityId,
    })),
  };
}

reportsRouter.get('/', async (req, res) => {
  const r = range(req);
  res.json(await buildReport(r.from, r.to, r.group));
});

const brl = (c: number) => formatBRL(c).replace(/\s/g, ' ');
reportsRouter.get('/export.csv', async (req, res) => {
  const { from, to, group } = range(req);
  const r = await buildReport(from, to, group);
  const rows: (string | number)[][] = [
    ['Relatório Rota 304', `${dayKey(from)} a ${dayKey(to)}`],
    [],
    ['Indicador', 'Valor'],
    ['Faturamento', brl(r.kpis.revenue)],
    ['Contas', r.kpis.orders],
    ['Ticket médio', brl(r.kpis.avgTicket)],
    ['Pessoas', r.kpis.people],
    ['Taxa de serviço', brl(r.kpis.service)],
    ['Descontos', brl(r.kpis.discounts)],
    ['Cancelamentos (itens)', `${r.kpis.canceledCount} / ${brl(r.kpis.canceledValue)}`],
    ['Tempo médio de preparo (min)', r.kpis.avgPrep],
    ['Giro de mesas (contas/mesa/dia)', r.kpis.turnover],
    ['Permanência média (min)', r.kpis.avgOccupancy],
    [],
    ['Período', 'Faturamento', 'Contas'],
    ...r.series.map((s) => [s.label, brl(s.revenue), s.orders]),
    [],
    ['Produto', 'Qtd', 'Faturamento'],
    ...r.topProducts.map((p) => [p.name, p.qty, brl(p.revenue)]),
    [],
    ['Categoria', 'Qtd', 'Faturamento'],
    ...r.byCategory.map((p) => [p.name, p.qty, brl(p.revenue)]),
    [],
    ['Garçom', 'Contas', 'Faturamento'],
    ...r.byWaiter.map((p) => [p.name, p.orders, brl(p.revenue)]),
    [],
    ['Forma de pagamento', 'Qtd', 'Valor'],
    ...r.byPayment.map((p) => [p.method, p.count, brl(p.revenue)]),
    [],
    ['Hora', 'Contas', 'Faturamento'],
    ...r.peakHours.map((h) => [h.hour, h.orders, brl(h.revenue)]),
    [],
    ['Setor', 'Preparo médio (min)'],
    ...r.prepTime.map((p) => [p.sector, p.minutes]),
    [],
    ['Data', 'Ação', 'Usuário', 'Autorizado por', 'Comanda', 'Detalhes'],
    ...r.events.map((e) => [e.date.toLocaleString('pt-BR'), e.action, e.user ?? '', e.authorizedBy ?? '', e.orderId ?? '', e.details]),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="relatorio-${dayKey(from)}-${dayKey(to)}.csv"`);
  res.send(toCSV(rows));
});

reportsRouter.get('/export.pdf', async (req, res) => {
  const { from, to, group } = range(req);
  const r = await buildReport(from, to, group);
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="relatorio-${dayKey(from)}-${dayKey(to)}.pdf"`);
  doc.pipe(res);
  const ORANGE = '#F0790F',
    DARK = '#2B1B10';
  doc.rect(0, 0, doc.page.width, 70).fill(DARK);
  doc.fillColor(ORANGE).font('Helvetica-Bold').fontSize(22).text('ROTA 304', 40, 22);
  doc
    .fillColor('#F6F1E4')
    .fontSize(10)
    .font('Helvetica')
    .text(`Relatório de vendas · ${from.toLocaleDateString('pt-BR')} a ${to.toLocaleDateString('pt-BR')}`, 40, 48);
  doc.moveDown(2).fillColor(DARK);
  const table = (title: string, head: string[], rows: (string | number)[][]) => {
    if (doc.y > 720) doc.addPage();
    doc.moveDown(0.6).font('Helvetica-Bold').fontSize(12).fillColor(ORANGE).text(title, 40).fillColor(DARK).fontSize(9);
    const w = (doc.page.width - 80) / head.length;
    const line = (cells: (string | number)[], bold = false) => {
      if (doc.y > 780) doc.addPage();
      const y = doc.y;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica');
      cells.forEach((c, i) => doc.text(String(c), 40 + i * w, y, { width: w - 6, align: i === 0 ? 'left' : 'right', lineBreak: false }));
      doc.moveDown(0.35);
    };
    line(head, true);
    rows.forEach((row) => line(row));
  };
  table(
    'Indicadores',
    ['Indicador', 'Valor'],
    [
      ['Faturamento', brl(r.kpis.revenue)],
      ['Contas fechadas', r.kpis.orders],
      ['Ticket médio', brl(r.kpis.avgTicket)],
      ['Ticket por pessoa', brl(r.kpis.avgPerPerson)],
      ['Taxa de serviço', brl(r.kpis.service)],
      ['Descontos', brl(r.kpis.discounts)],
      ['Itens cancelados', `${r.kpis.canceledCount} (${brl(r.kpis.canceledValue)})`],
      ['Preparo médio', `${r.kpis.avgPrep} min`],
      ['Giro de mesas', `${r.kpis.turnover} contas/mesa/dia`],
      ['Permanência média', `${r.kpis.avgOccupancy} min`],
    ],
  );
  table(
    'Vendas por período',
    ['Período', 'Contas', 'Faturamento'],
    r.series.map((s) => [s.label, s.orders, brl(s.revenue)]),
  );
  table(
    'Produtos mais vendidos',
    ['Produto', 'Qtd', 'Faturamento'],
    r.topProducts.map((p) => [p.name, p.qty, brl(p.revenue)]),
  );
  table(
    'Por categoria',
    ['Categoria', 'Qtd', 'Faturamento'],
    r.byCategory.map((p) => [p.name, p.qty, brl(p.revenue)]),
  );
  table(
    'Por garçom',
    ['Garçom', 'Contas', 'Faturamento'],
    r.byWaiter.map((p) => [p.name, p.orders, brl(p.revenue)]),
  );
  table(
    'Por forma de pagamento',
    ['Forma', 'Qtd', 'Valor'],
    r.byPayment.map((p) => [p.method, p.count, brl(p.revenue)]),
  );
  table(
    'Horários de pico',
    ['Hora', 'Contas', 'Faturamento'],
    r.peakHours.map((h) => [h.hour, h.orders, brl(h.revenue)]),
  );
  table(
    'Tempo médio de preparo',
    ['Setor', 'Minutos'],
    r.prepTime.map((p) => [p.sector, p.minutes]),
  );
  table(
    'Cancelamentos, descontos e estornos',
    ['Data', 'Ação', 'Usuário', 'Autorizou'],
    r.events.slice(0, 60).map((e) => [e.date.toLocaleDateString('pt-BR'), e.action, e.user ?? '-', e.authorizedBy ?? '-']),
  );
  doc.end();
});

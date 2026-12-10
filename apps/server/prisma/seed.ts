/* Dados de exemplo realistas: 3 setores de salão, 20 mesas, 3 setores de produção, ~40 produtos,
   usuários de cada perfil e 30 dias de histórico de vendas para os relatórios. */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { calcBill, PAYMENT_METHODS, DEFAULT_SETTINGS } from '@rota/shared';
import { CATEGORIES } from './seed-data';

const prisma = new PrismaClient();
const h = (s: string) => bcrypt.hashSync(s, 8);
let seedRand = 304;
const rnd = () => (seedRand = (seedRand * 16807) % 2147483647) / 2147483647;
const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];

export async function seed() {
  const userData = [
    // Dono: entra pelo PIN (como garçom) ou por usuário/senha, com acesso total
    { name: 'Guilherme', username: 'guilherme', passwordHash: h('guilherme123'), pinHash: h('1234'), role: 'ADMIN' },
    { name: 'Seu Raimundo (Gerente)', username: 'gerente', passwordHash: h('gerente123'), role: 'GERENTE' },
    { name: 'Francisca (Caixa)', username: 'caixa', passwordHash: h('caixa123'), role: 'CAIXA' },
    { name: 'Dona Lúcia (Cozinha)', username: 'cozinha', passwordHash: h('cozinha123'), role: 'COZINHA' },
  ];
  const users: { id: number; name: string }[] = [];
  for (const data of userData) users.push(await prisma.user.create({ data }));

  await prisma.setting.create({
    data: { key: 'restaurant', value: JSON.stringify({ ...DEFAULT_SETTINGS, pixKey: 'pix@rota304.com.br', cnpj: '00.000.000/0001-00' }) },
  });

  const sectors: Record<string, { id: number }> = {};
  for (const [name, icon] of [
    ['Cozinha', '🔥'],
    ['Bar', '🥤'],
    ['Sobremesas', '🍮'],
  ])
    sectors[name] = await prisma.productionSector.create({ data: { name, icon } });

  const products: { id: number; price: number; sectorId: number; name: string }[] = [];
  for (const [ci, c] of CATEGORIES.entries()) {
    const cat = await prisma.category.create({ data: { name: c.name, icon: c.icon, order: ci } });
    for (const [name, price, description, x = {}] of c.items) {
      products.push(
        await prisma.product.create({
          data: {
            name,
            price,
            description,
            categoryId: cat.id,
            sectorId: sectors[c.sector].id,
            featured: !!x.featured,
            trackStock: x.stock !== undefined,
            stock: x.stock ?? 0,
            minStock: x.minStock ?? 0,
            recipe: x.recipe ?? '',
            variantsJson: JSON.stringify(x.variants ?? []),
            addonsJson: JSON.stringify(x.addons ?? []),
          },
        }),
      );
    }
  }

  // Mapa: Salão (1-10), Varanda (11-16), Balcão (17-20)
  const areas: { id: number }[] = [];
  for (const [order, name] of ['Salão', 'Varanda', 'Balcão'].entries()) areas.push(await prisma.area.create({ data: { name, order } }));
  const tables: { id: number }[] = [];
  for (let n = 1; n <= 20; n++) {
    const [area, idx, shape, seats] =
      n <= 10
        ? [areas[0], n - 1, n % 3 === 0 ? 'rect' : n % 2 ? 'square' : 'round', n % 3 === 0 ? 6 : 4]
        : n <= 16
          ? [areas[1], n - 11, n % 2 ? 'round' : 'square', 4]
          : [areas[2], n - 17, 'round', 2];
    const cols = area === areas[2] ? 4 : 5;
    tables.push(
      await prisma.table.create({
        data: {
          number: n,
          areaId: area.id,
          shape: shape as string,
          seats: seats as number,
          x: 40 + ((idx as number) % cols) * 200,
          y: 30 + Math.floor((idx as number) / cols) * 150,
        },
      }),
    );
  }

  // SEED_DEMO=false: começa limpo (sem vendas/reservas fictícias) — para uso real
  if (process.env.SEED_DEMO !== 'false') await demoHistory(users, products, tables);
  console.log(`✅ Seed: ${users.length} usuários, ${products.length} produtos, ${tables.length} mesas`);
}

if (import.meta.url === `file://${process.argv[1]}`) seed().finally(() => prisma.$disconnect());


async function demoHistory(users: { id: number; name: string }[], products: { id: number; price: number; sectorId: number; name: string }[], tables: { id: number }[]) {
  const waiters = [users[0]];
  // Histórico de 30 dias (comandas fechadas) para relatórios
  const now = new Date();
  for (let d = 30; d >= 1; d--) {
    const day = new Date(now);
    day.setDate(now.getDate() - d);
    const session = await prisma.cashSession.create({
      data: {
        openedById: users[2].id,
        openingAmount: 20000,
        openedAt: new Date(day.setHours(6, 0, 0, 0)),
        closedById: users[2].id,
        closedAt: new Date(new Date(day).setHours(18, 30)),
      },
    });
    const count = 12 + Math.floor(rnd() * 14) + (day.getDay() === 0 || day.getDay() === 6 ? 10 : 0);
    const totalsByMethod: Record<string, number> = {};
    for (let k = 0; k < count; k++) {
      const hour = pick([7, 7, 8, 9, 11, 11, 12, 12, 12, 13, 13, 14, 15, 17]);
      const opened = new Date(day);
      opened.setHours(hour, Math.floor(rnd() * 60));
      const closed = new Date(opened.getTime() + (25 + rnd() * 60) * 60000);
      const people = 1 + Math.floor(rnd() * 5);
      const chosen = Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => pick(products));
      const items = chosen.map((p) => ({ unitPrice: p.price, qty: 1 + Math.floor(rnd() * 2), p }));
      const canceledOne = rnd() < 0.05;
      const discount = rnd() < 0.08 ? 1000 : 0;
      const serviceRate = rnd() < 0.85 ? 1000 : 0;
      const t = calcBill({
        items: items.map((i, ix) => ({ ...i, canceled: canceledOne && ix === 0 })),
        serviceRate,
        discountType: discount ? 'VALUE' : null,
        discountValue: discount,
      });
      const method = pick([...PAYMENT_METHODS, 'PIX', 'CREDITO']);
      totalsByMethod[method] = (totalsByMethod[method] ?? 0) + t.total;
      const order = await prisma.order.create({
        data: {
          type: rnd() < 0.85 ? 'MESA' : pick(['BALCAO', 'RETIRADA', 'DELIVERY']),
          tableId: pick(tables).id,
          people,
          waiterId: pick(waiters).id,
          status: 'CLOSED',
          openedAt: opened,
          closedAt: closed,
          serviceRate,
          discountType: discount ? 'VALUE' : null,
          discountValue: discount,
          subtotal: t.subtotal,
          total: t.total,
          cashSessionId: session.id,
        },
      });
      for (const sec of new Set(items.map((i) => i.p.sectorId))) {
        const created = new Date(opened.getTime() + 3 * 60000);
        const ready = new Date(created.getTime() + (8 + rnd() * 25) * 60000);
        const ticket = await prisma.ticket.create({
          data: {
            orderId: order.id,
            sectorId: sec,
            status: 'DELIVERED',
            createdAt: created,
            startedAt: created,
            readyAt: ready,
            deliveredAt: ready,
          },
        });
        for (const [ix, i] of items.entries())
          if (i.p.sectorId === sec)
            await prisma.orderItem.create({
              data: {
                orderId: order.id,
                productId: i.p.id,
                sectorId: sec,
                ticketId: ticket.id,
                name: i.p.name,
                unitPrice: i.unitPrice,
                qty: i.qty,
                status: canceledOne && ix === 0 ? 'CANCELED' : 'SENT',
                cancelReason: canceledOne && ix === 0 ? 'Cliente desistiu' : null,
                createdAt: created,
              },
            });
      }
      await prisma.payment.create({
        data: { orderId: order.id, method, amount: t.total, received: t.total, cashSessionId: session.id, createdAt: closed },
      });
      if (canceledOne)
        await prisma.auditLog.create({
          data: {
            userId: order.waiterId,
            action: 'cancelar_item',
            entity: 'comanda',
            entityId: order.id,
            details: JSON.stringify({ motivo: 'Cliente desistiu' }),
            authorizedById: users[1].id,
            authorizedBy: users[1].name,
            createdAt: closed,
          },
        });
      if (discount)
        await prisma.auditLog.create({
          data: {
            userId: users[2].id,
            action: 'desconto',
            entity: 'comanda',
            entityId: order.id,
            details: JSON.stringify({ valor: discount }),
            authorizedById: users[1].id,
            authorizedBy: users[1].name,
            createdAt: closed,
          },
        });
    }
    const expected = { ...totalsByMethod, DINHEIRO: (totalsByMethod.DINHEIRO ?? 0) + 20000 };
    await prisma.cashSession.update({
      where: { id: session.id },
      data: { expectedJson: JSON.stringify(expected), countedJson: JSON.stringify(expected) },
    });
  }

  // Reserva de hoje à noite
  const tonight = new Date();
  tonight.setHours(19, 30, 0, 0);
  await prisma.reservation.create({
    data: { name: 'Família Albuquerque', phone: '(88) 99999-0304', people: 6, date: tonight, tableId: tables[2].id, notes: 'Aniversário' },
  });
}

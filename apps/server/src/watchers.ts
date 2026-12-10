import { prisma } from './db';
import { emit } from './lib/realtime';
import { getSettings } from './lib/settings';

/** Alertas periódicos: pedidos atrasados na produção e reservas atrasadas. */
const warned = new Set<string>();
export function startWatchers() {
  setInterval(() => void tick().catch((e) => console.error('watcher', e)), 60_000);
}
async function tick() {
  const s = await getSettings();
  const now = Date.now();
  const late = await prisma.ticket.findMany({
    where: { status: { in: ['NEW', 'PREPARING'] }, createdAt: { lt: new Date(now - s.delayMinutes * 60e3) } },
    include: { order: { include: { table: true } }, sector: true },
  });
  for (const t of late) {
    const k = `t${t.id}`;
    if (warned.has(k)) continue;
    warned.add(k);
    emit('notify', {
      text: `⏰ Atraso: ${t.order.table ? `mesa ${t.order.table.number}` : `#${t.order.id}`} (${t.sector.name}) há mais de ${s.delayMinutes} min`,
      kind: 'warning',
    });
  }
  const resv = await prisma.reservation.findMany({
    where: { status: 'CONFIRMED', date: { lt: new Date(now - s.reservationToleranceMinutes * 60e3), gt: new Date(now - 6 * 3600e3) } },
  });
  for (const r of resv) {
    const k = `r${r.id}`;
    if (warned.has(k)) continue;
    warned.add(k);
    emit('notify', { text: `📅 Reserva de ${r.name} (${r.people}p) está atrasada`, kind: 'warning' });
    emit('tables');
    emit('reservations');
  }
}

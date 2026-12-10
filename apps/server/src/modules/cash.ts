import { Router } from 'express';
import { cashCloseSchema, cashMoveSchema, cashOpenSchema } from '@rota/shared';
import { prisma } from '../db';
import { requirePerm } from '../lib/auth';
import { HttpError, idParam, parse } from '../lib/http';
import { audit } from '../lib/audit';
import { emit } from '../lib/realtime';
import { currentSession, requireOpenSession, sessionSummary } from '../services/cash';

export const cashRouter = Router();
cashRouter.use(requirePerm('caixa.operar'));

cashRouter.get('/current', async (_req, res) => {
  const s = await currentSession();
  res.json(s ? await sessionSummary(s.id) : null);
});

cashRouter.post('/open', async (req, res) => {
  const { openingAmount } = parse(cashOpenSchema, req.body);
  if (await currentSession()) throw new HttpError(409, 'Já existe um caixa aberto');
  const s = await prisma.cashSession.create({ data: { openedById: req.user!.id, openingAmount } });
  await audit(req, 'abrir_caixa', 'caixa', s.id, { fundo: openingAmount });
  emit('cash');
  res.status(201).json(await sessionSummary(s.id));
});

cashRouter.post('/movements', async (req, res) => {
  const d = parse(cashMoveSchema, req.body);
  const s = await requireOpenSession();
  if (d.type === 'SANGRIA') {
    const { expected } = await sessionSummary(s.id);
    if (d.amount > expected.DINHEIRO) throw new HttpError(400, 'Sangria maior que o dinheiro em caixa');
  }
  await prisma.cashMovement.create({ data: { ...d, sessionId: s.id, userId: req.user!.id } });
  await audit(req, d.type.toLowerCase(), 'caixa', s.id, { valor: d.amount, motivo: d.reason });
  emit('cash');
  res.status(201).json(await sessionSummary(s.id));
});

cashRouter.post('/close', async (req, res) => {
  const { counted, notes } = parse(cashCloseSchema, req.body);
  const s = await requireOpenSession();
  const open = await prisma.order.count({ where: { status: 'OPEN', payments: { some: { cashSessionId: s.id, refunded: false } } } });
  if (open) throw new HttpError(409, `Há ${open} comanda(s) aberta(s) com pagamento parcial neste caixa. Feche-as antes.`);
  const { expected } = await sessionSummary(s.id);
  await prisma.cashSession.update({
    where: { id: s.id },
    data: {
      closedAt: new Date(),
      closedById: req.user!.id,
      countedJson: JSON.stringify(counted),
      expectedJson: JSON.stringify(expected),
      notes,
    },
  });
  const report = await sessionSummary(s.id);
  await audit(req, 'fechar_caixa', 'caixa', s.id, { esperado: expected, contado: counted, diferenca: report.diff });
  emit('cash');
  res.json(report);
});

cashRouter.get('/sessions', async (_req, res) => {
  const list = await prisma.cashSession.findMany({ orderBy: { openedAt: 'desc' }, take: 60 });
  const users = Object.fromEntries((await prisma.user.findMany({ select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  res.json(
    list.map((s) => ({
      id: s.id,
      openedAt: s.openedAt,
      closedAt: s.closedAt,
      openingAmount: s.openingAmount,
      openedBy: users[s.openedById],
      closedBy: s.closedById ? users[s.closedById] : null,
    })),
  );
});
cashRouter.get('/sessions/:id', async (req, res) => res.json(await sessionSummary(idParam(req))));

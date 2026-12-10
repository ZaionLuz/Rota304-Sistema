import { Router } from 'express';
import { userSchema } from '@rota/shared';
import { prisma } from '../db';
import { hash, requirePerm } from '../lib/auth';
import { HttpError, idParam, notFound, parse } from '../lib/http';
import { audit } from '../lib/audit';

export const usersRouter = Router();
usersRouter.use(requirePerm('admin.gerir'));
const select = { id: true, name: true, username: true, role: true, active: true, createdAt: true, pinHash: true } as const;
const view = ({ pinHash, ...u }: { pinHash: string | null } & Record<string, unknown>) => ({ ...u, hasPin: !!pinHash });

usersRouter.get('/', async (_req, res) => {
  res.json((await prisma.user.findMany({ select, orderBy: { name: 'asc' } })).map(view));
});

function toData(d: ReturnType<typeof userSchema.parse>) {
  if (d.role === 'GARCOM' && d.pin === undefined && d.username === undefined) {
    /* ok */
  }
  return {
    name: d.name,
    role: d.role,
    active: d.active ?? true,
    ...(d.username !== undefined ? { username: d.username || null } : {}),
    ...(d.password ? { passwordHash: hash(d.password) } : {}),
    ...(d.pin ? { pinHash: hash(d.pin) } : {}),
  };
}

usersRouter.post('/', async (req, res) => {
  const d = parse(userSchema, req.body);
  if (d.role === 'GARCOM' ? !d.pin : !(d.username && d.password))
    throw new HttpError(400, d.role === 'GARCOM' ? 'Garçom precisa de PIN' : 'Informe usuário e senha');
  const u = await prisma.user.create({ data: toData(d), select });
  await audit(req, 'criar', 'usuario', u.id, { name: u.name, role: u.role });
  res.status(201).json(view(u));
});

usersRouter.put('/:id', async (req, res) => {
  const id = idParam(req);
  if (!(await prisma.user.findUnique({ where: { id } }))) throw notFound('Usuário');
  const d = parse(userSchema, req.body);
  if (id === req.user!.id && d.active === false) throw new HttpError(400, 'Você não pode desativar a si mesmo');
  const u = await prisma.user.update({ where: { id }, data: toData(d), select });
  await audit(req, 'editar', 'usuario', id, { name: u.name, role: u.role, active: u.active });
  res.json(view(u));
});

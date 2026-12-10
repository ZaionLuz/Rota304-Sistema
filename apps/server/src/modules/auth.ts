import { Router } from 'express';
import { loginPasswordSchema, loginPinSchema, managerAuthSchema, type Role } from '@rota/shared';
import { prisma } from '../db';
import { authenticate, authorizeManager, check, signToken } from '../lib/auth';
import { HttpError, parse } from '../lib/http';
import { audit } from '../lib/audit';

export const authRouter = Router();
const issue = (u: { id: number; name: string; role: string }) => {
  const user = { id: u.id, name: u.name, role: u.role as Role };
  return { token: signToken(user), user };
};

/** Lista pública de quem entra por PIN (garçons e quem tiver PIN cadastrado) */
authRouter.get('/waiters', async (_req, res) => {
  res.json(
    await prisma.user.findMany({
      where: { pinHash: { not: null }, active: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
  );
});

authRouter.post('/pin', async (req, res) => {
  const { userId, pin } = parse(loginPinSchema, req.body);
  const u = await prisma.user.findUnique({ where: { id: userId } });
  if (!u || !u.active || !check(pin, u.pinHash)) throw new HttpError(401, 'PIN incorreto');
  await audit({ user: { id: u.id, name: u.name } } as never, 'login', 'user', u.id, { via: 'pin' });
  res.json(issue(u));
});

authRouter.post('/login', async (req, res) => {
  const { username, password } = parse(loginPasswordSchema, req.body);
  const u = await prisma.user.findUnique({ where: { username } });
  if (!u || !u.active || !check(password, u.passwordHash)) throw new HttpError(401, 'Usuário ou senha incorretos');
  await audit({ user: { id: u.id, name: u.name } } as never, 'login', 'user', u.id, { via: 'senha' });
  res.json(issue(u));
});

authRouter.get('/me', authenticate, (req, res) => res.json(req.user));

/** Pré-validação de senha de gerente (UI) */
authRouter.post('/check-manager', authenticate, async (req, res) => {
  const u = await authorizeManager(parse(managerAuthSchema, req.body));
  res.json({ ok: true, name: u.name });
});

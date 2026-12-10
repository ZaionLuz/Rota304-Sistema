import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { can, type Permission, type Role } from '@rota/shared';
import { prisma } from '../db';
import { HttpError } from './http';

const SECRET = process.env.JWT_SECRET || 'rota304-dev-secret';
export interface AuthUser {
  id: number;
  name: string;
  role: Role;
}
declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export const hash = (s: string) => bcrypt.hashSync(s, 8);
export const check = (s: string, h?: string | null) => !!h && bcrypt.compareSync(s, h);
export const signToken = (u: AuthUser) => jwt.sign(u, SECRET, { expiresIn: '14h' });
export function verifyToken(token: string): AuthUser {
  try {
    const { id, name, role } = jwt.verify(token, SECRET) as AuthUser;
    return { id, name, role };
  } catch {
    throw new HttpError(401, 'Sessão expirada. Entre novamente.');
  }
}

export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) throw new HttpError(401, 'Faça login para continuar');
  req.user = verifyToken(h.slice(7));
  next();
}

export const requirePerm =
  (...perms: Permission[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!perms.some((p) => can(req.user?.role, p))) throw new HttpError(403, 'Seu perfil não tem acesso a esta ação');
    next();
  };

/** Valida senha de gerente/admin para ações sensíveis. */
export async function authorizeManager(auth?: { username: string; password: string }) {
  if (!auth) throw new HttpError(403, 'Esta ação exige a senha do gerente');
  const u = await prisma.user.findUnique({ where: { username: auth.username } });
  if (!u || !u.active || !check(auth.password, u.passwordHash) || !can(u.role as Role, 'acoes.autorizar'))
    throw new HttpError(403, 'Senha de gerente inválida');
  return u;
}

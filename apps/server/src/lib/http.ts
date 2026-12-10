import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodType } from 'zod';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const notFound = (what = 'Registro') => new HttpError(404, `${what} não encontrado(a)`);

export function parse<T>(schema: ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (!r.success) throw new HttpError(400, r.error.issues.map((i) => i.message).join('; '));
  return r.data;
}
export const idParam = (req: Request, name = 'id') => {
  const n = Number(req.params[name]);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, 'Identificador inválido');
  return n;
};

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof ZodError) return res.status(400).json({ error: err.issues.map((i) => i.message).join('; ') });
  if (err instanceof Error && /Pagamentos|Valor|Item|partes/.test(err.message) && !('code' in err))
    return res.status(400).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Erro interno. Tente novamente ou chame o gerente.' });
}

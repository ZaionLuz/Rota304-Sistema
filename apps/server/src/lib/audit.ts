import type { Request } from 'express';
import { prisma, type Tx } from '../db';

export function audit(
  req: Request | null,
  action: string,
  entity: string,
  entityId: number | null,
  details: Record<string, unknown> = {},
  authorizedBy?: { id: number; name: string },
  db: Tx = prisma,
) {
  return db.auditLog.create({
    data: {
      userId: req?.user?.id,
      userName: req?.user?.name,
      action,
      entity,
      entityId,
      details: JSON.stringify(details),
      authorizedById: authorizedBy?.id,
      authorizedBy: authorizedBy?.name,
    },
  });
}

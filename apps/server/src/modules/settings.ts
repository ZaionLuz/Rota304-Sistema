import { Router } from 'express';
import { z } from 'zod';
import { requirePerm } from '../lib/auth';
import { getSettings, saveSettings } from '../lib/settings';
import { parse } from '../lib/http';
import { audit } from '../lib/audit';
import { emit } from '../lib/realtime';

export const settingsRouter = Router();
settingsRouter.get('/', async (_req, res) => res.json(await getSettings()));

const schema = z
  .object({
    name: z.string().min(2),
    serviceRate: z.number().int().min(0).max(3000),
    couvert: z.number().int().min(0),
    couvertEnabled: z.boolean(),
    delayMinutes: z.number().int().min(1).max(240),
    reservationToleranceMinutes: z.number().int().min(0).max(180),
    pixKey: z.string(),
    city: z.string(),
    cnpj: z.string(),
    address: z.string(),
    printers: z.array(z.object({ name: z.string(), sectorId: z.number().int().optional(), kind: z.enum(['conta', 'producao']) })),
  })
  .partial();

settingsRouter.put('/', requirePerm('admin.gerir'), async (req, res) => {
  const patch = parse(schema, req.body);
  const s = await saveSettings(patch);
  await audit(req, 'configuracoes', 'restaurante', null, patch);
  emit('settings');
  res.json(s);
});

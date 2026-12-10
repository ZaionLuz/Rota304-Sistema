import { DEFAULT_SETTINGS, type RestaurantSettings } from '@rota/shared';
import { prisma } from '../db';

export async function getSettings(): Promise<RestaurantSettings> {
  const row = await prisma.setting.findUnique({ where: { key: 'restaurant' } });
  return { ...DEFAULT_SETTINGS, ...(row ? JSON.parse(row.value) : {}) };
}
export async function saveSettings(patch: Partial<RestaurantSettings>) {
  const value = JSON.stringify({ ...(await getSettings()), ...patch });
  await prisma.setting.upsert({ where: { key: 'restaurant' }, update: { value }, create: { key: 'restaurant', value } });
  return getSettings();
}

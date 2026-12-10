import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** Cria um banco SQLite de teste novo (apps/server/prisma/test.db) e carrega o seed. */
export default function setup() {
  const cwd = path.resolve(__dirname, '..');
  const db = path.join(cwd, 'prisma', 'test.db');
  fs.rmSync(db, { force: true });
  const env = { ...process.env, DATABASE_URL: 'file:./test.db' };
  execSync('npx prisma db push --skip-generate', { cwd, env, stdio: 'ignore' });
  execSync('npx tsx prisma/seed-if-empty.ts', { cwd, env, stdio: 'ignore' });
  return () => fs.rmSync(db, { force: true });
}

// Ajusta o provider do Prisma conforme a DATABASE_URL (sqlite local / postgresql em produção).
import fs from 'node:fs';
const file = new URL('../apps/server/prisma/schema.prisma', import.meta.url);
const url = process.env.DATABASE_URL ?? '';
const provider = /^postgres(ql)?:\/\//.test(url) ? 'postgresql' : 'sqlite';
const s = fs.readFileSync(file, 'utf8').replace(/provider = "(sqlite|postgresql)"/, `provider = "${provider}"`);
fs.writeFileSync(file, s);
console.log(`Prisma: banco ${provider}`);

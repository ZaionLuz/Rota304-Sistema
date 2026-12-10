import { PrismaClient } from '@prisma/client';
import { seed } from './seed';
const prisma = new PrismaClient();
if ((await prisma.user.count()) === 0) {
  console.log('Banco vazio — carregando dados de exemplo...');
  await seed();
}
await prisma.$disconnect();

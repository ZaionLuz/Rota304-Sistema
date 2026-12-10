import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { categorySchema, formatBRL, parseBRL, productSchema } from '@rota/shared';
import { prisma } from '../db';
import { requirePerm } from '../lib/auth';
import { HttpError, idParam, notFound, parse } from '../lib/http';
import { audit } from '../lib/audit';
import { emit } from '../lib/realtime';
import { parseCSV, toCSV } from '../lib/csv';

export const menuRouter = Router();
type ProductRow = Awaited<ReturnType<typeof prisma.product.findFirstOrThrow>>;
export const productView = ({ variantsJson, addonsJson, ...p }: ProductRow) => ({
  ...p,
  variants: JSON.parse(variantsJson),
  addons: JSON.parse(addonsJson),
  lowStock: p.trackStock && p.stock <= p.minStock,
});
const changed = () => emit('menu');

menuRouter.get('/', requirePerm('cardapio.ver'), async (_req, res) => {
  const [categories, products, sectors] = await Promise.all([
    prisma.category.findMany({ orderBy: [{ order: 'asc' }, { name: 'asc' }] }),
    prisma.product.findMany({ orderBy: { name: 'asc' } }),
    prisma.productionSector.findMany({ orderBy: { id: 'asc' } }),
  ]);
  res.json({ categories, products: products.map(productView), sectors });
});

// ── Categorias
menuRouter.post('/categories', requirePerm('cardapio.editar'), async (req, res) => {
  const c = await prisma.category.create({ data: parse(categorySchema, req.body) });
  await audit(req, 'criar', 'categoria', c.id, { name: c.name });
  changed();
  res.status(201).json(c);
});
menuRouter.put('/categories/:id', requirePerm('cardapio.editar'), async (req, res) => {
  const c = await prisma.category.update({ where: { id: idParam(req) }, data: parse(categorySchema, req.body) });
  changed();
  res.json(c);
});
menuRouter.delete('/categories/:id', requirePerm('cardapio.editar'), async (req, res) => {
  const id = idParam(req);
  if (await prisma.product.count({ where: { categoryId: id } }))
    throw new HttpError(409, 'Categoria tem produtos. Mova ou exclua os produtos antes.');
  await prisma.category.delete({ where: { id } });
  await audit(req, 'excluir', 'categoria', id);
  changed();
  res.status(204).end();
});

// ── Produtos
const toData = (d: z.infer<typeof productSchema>) => {
  const { variants, addons, ...rest } = d;
  return { ...rest, variantsJson: JSON.stringify(variants), addonsJson: JSON.stringify(addons) };
};
menuRouter.post('/products', requirePerm('cardapio.editar'), async (req, res) => {
  const p = await prisma.product.create({ data: toData(parse(productSchema, req.body)) });
  await audit(req, 'criar', 'produto', p.id, { name: p.name, price: p.price });
  changed();
  res.status(201).json(productView(p));
});
menuRouter.put('/products/:id', requirePerm('cardapio.editar'), async (req, res) => {
  const id = idParam(req);
  const before = await prisma.product.findUnique({ where: { id } });
  if (!before) throw notFound('Produto');
  const p = await prisma.product.update({ where: { id }, data: toData(parse(productSchema, req.body)) });
  if (before.price !== p.price) await audit(req, 'alterar_preco', 'produto', id, { name: p.name, de: before.price, para: p.price });
  changed();
  res.json(productView(p));
});
/** Pausar/ativar rápido (também usado pela cozinha quando acaba algo) */
menuRouter.patch('/products/:id/active', requirePerm('cardapio.editar', 'cozinha.ver'), async (req, res) => {
  const { active } = parse(z.object({ active: z.boolean() }), req.body);
  const p = await prisma.product.update({ where: { id: idParam(req) }, data: { active } });
  await audit(req, active ? 'ativar' : 'pausar', 'produto', p.id, { name: p.name });
  changed();
  res.json(productView(p));
});
menuRouter.delete('/products/:id', requirePerm('cardapio.editar'), async (req, res) => {
  const id = idParam(req);
  if (await prisma.orderItem.count({ where: { productId: id } }))
    throw new HttpError(409, 'Produto já foi vendido e não pode ser excluído — pause-o em vez disso.');
  await prisma.product.delete({ where: { id } });
  await audit(req, 'excluir', 'produto', id);
  changed();
  res.status(204).end();
});

/** Upload de foto em dataURL (base64) */
menuRouter.post('/upload', requirePerm('cardapio.editar'), async (req, res) => {
  const { dataUrl } = parse(z.object({ dataUrl: z.string() }), req.body);
  const m = dataUrl.match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/);
  if (!m) throw new HttpError(400, 'Envie uma imagem PNG, JPG ou WEBP');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 5 * 1024 * 1024) throw new HttpError(400, 'Imagem muito grande (máx. 5 MB)');
  const name = `produto-${Date.now()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
  fs.writeFileSync(path.resolve('uploads', name), buf);
  res.json({ url: `/uploads/${name}` });
});

// ── Setores de produção
const sectorSchema = z.object({
  name: z.string().trim().min(2),
  icon: z.string().default('🔥'),
  printer: z.string().nullable().optional(),
});
menuRouter.post('/sectors', requirePerm('admin.gerir'), async (req, res) => {
  const s = await prisma.productionSector.create({ data: parse(sectorSchema, req.body) });
  changed();
  res.status(201).json(s);
});
menuRouter.put('/sectors/:id', requirePerm('admin.gerir'), async (req, res) => {
  const s = await prisma.productionSector.update({ where: { id: idParam(req) }, data: parse(sectorSchema, req.body) });
  changed();
  res.json(s);
});

// ── CSV
const HEAD = [
  'nome',
  'categoria',
  'setor',
  'preco',
  'descricao',
  'ativo',
  'destaque',
  'controla_estoque',
  'estoque',
  'estoque_minimo',
  'variacoes_json',
  'adicionais_json',
  'ficha_tecnica',
];
menuRouter.get('/export.csv', requirePerm('cardapio.editar'), async (_req, res) => {
  const ps = await prisma.product.findMany({
    include: { category: true, sector: true },
    orderBy: [{ categoryId: 'asc' }, { name: 'asc' }],
  });
  const rows = ps.map((p) => [
    p.name,
    p.category.name,
    p.sector.name,
    formatBRL(p.price).replace(/[^\d,.]/g, ''),
    p.description,
    p.active ? 'sim' : 'nao',
    p.featured ? 'sim' : 'nao',
    p.trackStock ? 'sim' : 'nao',
    p.stock,
    p.minStock,
    p.variantsJson,
    p.addonsJson,
    p.recipe,
  ]);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="cardapio-rota304.csv"');
  res.send(toCSV([HEAD, ...rows]));
});

/** Importa CSV: atualiza por nome (case-insensitive) ou cria. Cria categorias que não existirem. */
menuRouter.post('/import', requirePerm('cardapio.editar'), async (req, res) => {
  const { csv } = parse(z.object({ csv: z.string().min(1, 'Arquivo vazio') }), req.body);
  const [head, ...rows] = parseCSV(csv);
  const col = (n: string) => head.findIndex((h) => h.trim().toLowerCase() === n);
  for (const req of ['nome', 'categoria', 'preco']) if (col(req) < 0) throw new HttpError(400, `Coluna obrigatória ausente: ${req}`);
  const sectors = await prisma.productionSector.findMany();
  const yes = (v?: string) => /^(sim|s|1|true|x)$/i.test(v?.trim() ?? '');
  const errors: string[] = [];
  let created = 0,
    updated = 0;
  await prisma.$transaction(async (tx) => {
    for (const [i, r] of rows.entries()) {
      const get = (n: string) => (col(n) >= 0 ? (r[col(n)]?.trim() ?? '') : '');
      try {
        const existing = (await tx.product.findMany({ where: { name: get('nome') } }))[0];
        // colunas ausentes no CSV mantêm o valor atual do produto
        const has = (n: string) => col(n) >= 0;
        const catName = get('categoria');
        const cat = (await tx.category.findUnique({ where: { name: catName } })) ?? (await tx.category.create({ data: { name: catName } }));
        const sector =
          sectors.find((s) => s.name.toLowerCase() === get('setor').toLowerCase()) ??
          sectors.find((s) => s.id === existing?.sectorId) ??
          sectors[0];
        const data = parse(productSchema, {
          name: get('nome'),
          categoryId: cat.id,
          sectorId: sector.id,
          price: parseBRL(get('preco')),
          description: has('descricao') ? get('descricao') : (existing?.description ?? ''),
          active: has('ativo') ? yes(get('ativo')) : (existing?.active ?? true),
          featured: has('destaque') ? yes(get('destaque')) : (existing?.featured ?? false),
          trackStock: has('controla_estoque') ? yes(get('controla_estoque')) : (existing?.trackStock ?? false),
          stock: has('estoque') ? Number(get('estoque')) || 0 : (existing?.stock ?? 0),
          minStock: has('estoque_minimo') ? Number(get('estoque_minimo')) || 0 : (existing?.minStock ?? 0),
          recipe: has('ficha_tecnica') ? get('ficha_tecnica') : (existing?.recipe ?? ''),
          variants: JSON.parse((has('variacoes_json') ? get('variacoes_json') : existing?.variantsJson) || '[]'),
          addons: JSON.parse((has('adicionais_json') ? get('adicionais_json') : existing?.addonsJson) || '[]'),
        });
        if (!data.price) throw new Error('Preço inválido');
        if (existing) {
          await tx.product.update({ where: { id: existing.id }, data: toData(data) });
          updated++;
        } else {
          await tx.product.create({ data: toData(data) });
          created++;
        }
      } catch (e) {
        errors.push(`Linha ${i + 2}: ${(e as Error).message}`);
      }
    }
  });
  await audit(req, 'importar_csv', 'cardapio', null, { created, updated, errors: errors.length });
  changed();
  res.json({ created, updated, errors });
});

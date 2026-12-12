/* Banco em memória compatível com a parte do Prisma Client que o servidor usa.
 * Lê o schema.prisma para conhecer modelos, valores padrão e relações, e guarda tudo no
 * localStorage do navegador. Só existe no modo demo (vite.demo.config.ts). */
import schemaText from '../../server/prisma/schema.prisma?raw';

type Row = Record<string, any>;
type Field = { name: string; type: string; list: boolean; optional: boolean; def?: string; id?: boolean; unique?: boolean; rel?: Rel };
type Rel = { kind: 'one' | 'many'; target: string; local?: string; foreign?: string };
type Model = { name: string; key: string; fields: Record<string, Field>; idField: string };

const SCALARS = new Set(['Int', 'String', 'Boolean', 'DateTime', 'Float', 'Json']);
const models: Record<string, Model> = {};

// ---------- schema ----------
for (const m of schemaText.matchAll(/model (\w+) \{([\s\S]*?)\n\}/g)) {
  const model: Model = { name: m[1], key: m[1][0].toLowerCase() + m[1].slice(1), fields: {}, idField: 'id' };
  for (const raw of m[2].split('\n')) {
    const line = raw.replace(/\/\/.*$/, '').trim();
    const f = line.match(/^(\w+)\s+(\w+)(\[\])?(\?)?(.*)$/);
    if (!f || line.startsWith('@@')) continue;
    const field: Field = { name: f[1], type: f[2], list: !!f[3], optional: !!f[4] };
    const def = f[5].match(/@default\(((?:[^()]|\([^)]*\))*)\)/);
    if (def) field.def = def[1];
    if (/@id\b/.test(f[5])) { field.id = true; model.idField = field.name; }
    if (/@unique\b/.test(f[5])) field.unique = true;
    const rel = f[5].match(/@relation\((?:"[^"]*",\s*)?fields:\s*\[(\w+)\],\s*references:\s*\[(\w+)\]/);
    if (!SCALARS.has(field.type)) field.rel = rel ? { kind: 'one', target: field.type, local: rel[1], foreign: rel[2] } : { kind: field.list ? 'many' : 'one', target: field.type };
    model.fields[field.name] = field;
  }
  models[m[1]] = model;
}
// relações do lado "sem fk" (lista ou 1-1): procura a fk no modelo de destino
for (const model of Object.values(models))
  for (const f of Object.values(model.fields)) {
    if (!f.rel || f.rel.local) continue;
    const back = Object.values(models[f.rel.target].fields).find((g) => g.rel?.local && g.type === model.name);
    if (back) { f.rel.foreign = back.rel!.local; f.rel.local = undefined; (f.rel as any).fk = back.rel!.local; }
  }

// ---------- armazenamento ----------
const KEY = 'rota304.demo.db';
type Store = { tables: Record<string, Row[]>; seq: Record<string, number> };
let store: Store = { tables: {}, seq: {} };
const reviveDates = (_k: string, v: any) => (v && typeof v === 'object' && '$d' in v ? new Date(v.$d) : v);
const toJSONDates = (rows: Store) =>
  JSON.stringify(rows, function (k, v) {
    const raw = (this as any)[k];
    return raw instanceof Date ? { $d: raw.getTime() } : v;
  });
export function loadStore(): boolean {
  try {
    const s = localStorage.getItem(KEY);
    if (s) { store = JSON.parse(s, reviveDates); return true; }
  } catch { /* ignora */ }
  return false;
}
let saveTimer: any;
export function saveStore(now = false) {
  clearTimeout(saveTimer);
  const run = () => { try { localStorage.setItem(KEY, toJSONDates(store)); } catch { /* sem espaço: segue só em memória */ } };
  if (now) run(); else saveTimer = setTimeout(run, 150);
}
export function resetStore() { store = { tables: {}, seq: {} }; localStorage.removeItem(KEY); }
const T = (name: string) => (store.tables[name] ??= []);

// ---------- filtros ----------
const val = (v: any) => (v instanceof Date ? v.getTime() : v);
function matchScalar(v: any, cond: any): boolean {
  if (cond === null || typeof cond !== 'object' || cond instanceof Date) return val(v) === val(cond) || (cond === null && v == null);
  for (const [op, c] of Object.entries(cond)) {
    if (c === undefined) continue;
    const a = val(v), b = val(c);
    if (op === 'equals' && !(a === b || (c === null && v == null))) return false;
    if (op === 'in' && !(c as any[]).map(val).includes(a)) return false;
    if (op === 'notIn' && (c as any[]).map(val).includes(a)) return false;
    if (op === 'lt' && !(v != null && a < b)) return false;
    if (op === 'lte' && !(v != null && a <= b)) return false;
    if (op === 'gt' && !(v != null && a > b)) return false;
    if (op === 'gte' && !(v != null && a >= b)) return false;
    if (op === 'not' && matchScalar(v, c)) return false;
    if (op === 'contains' && !String(v ?? '').toLowerCase().includes(String(c).toLowerCase())) return false;
    if (op === 'startsWith' && !String(v ?? '').toLowerCase().startsWith(String(c).toLowerCase())) return false;
  }
  return true;
}
function related(model: Model, row: Row, f: Field): Row | Row[] | null {
  const rel = f.rel!;
  if (rel.local) return T(rel.target).find((r) => r[rel.foreign!] === row[rel.local!]) ?? null;
  const fk = (rel as any).fk as string;
  const rows = T(rel.target).filter((r) => r[fk] === row[model.idField]);
  return rel.kind === 'many' ? rows : rows[0] ?? null;
}
function match(model: Model, row: Row, where: any): boolean {
  if (!where) return true;
  for (const [k, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (k === 'AND') { if (![].concat(cond as any).every((w) => match(model, row, w))) return false; continue; }
    if (k === 'OR') { if (!(cond as any[]).some((w) => match(model, row, w))) return false; continue; }
    if (k === 'NOT') { if ([].concat(cond as any).some((w) => match(model, row, w))) return false; continue; }
    const f = model.fields[k];
    if (f?.rel) {
      const target = models[f.rel.target], r = related(model, row, f);
      if (Array.isArray(r)) {
        const c = cond as any;
        if (c.some && !r.some((x) => match(target, x, c.some))) return false;
        if (c.every && !r.every((x) => match(target, x, c.every))) return false;
        if (c.none && r.some((x) => match(target, x, c.none))) return false;
      } else {
        const c = cond as any;
        if (c === null) { if (r) return false; continue; }
        const w = c.is !== undefined ? c.is : c.isNot !== undefined ? null : c;
        if (c.isNot !== undefined) { if (r && match(target, r, c.isNot)) return false; continue; }
        if (w === null ? r : !r || !match(target, r, w)) return false;
      }
      continue;
    }
    if (!matchScalar(row[k], cond)) return false;
  }
  return true;
}

// ---------- leitura ----------
function sortRows(rows: Row[], orderBy: any) {
  const list = [].concat(orderBy ?? []).flatMap((o: any) => Object.entries(o));
  if (!list.length) return rows;
  return rows.slice().sort((a, b) => {
    for (const [k, dir] of list as [string, any][]) {
      const d = typeof dir === 'object' ? dir.sort : dir;
      const x = val(a[k]), y = val(b[k]);
      if (x === y) continue;
      if (x == null) return 1;
      if (y == null) return -1;
      return (x < y ? -1 : 1) * (d === 'desc' ? -1 : 1);
    }
    return 0;
  });
}
function shape(model: Model, row: Row, args: any = {}): Row {
  const { select, include } = args;
  const out: Row = {};
  if (select) {
    for (const [k, v] of Object.entries(select)) {
      if (!v) continue;
      if (k === '_count') { out._count = count(model, row, (v as any).select); continue; }
      const f = model.fields[k];
      out[k] = f?.rel ? shapeRel(model, row, f, v) : row[k];
    }
    return out;
  }
  for (const f of Object.values(model.fields)) if (!f.rel) out[f.name] = row[f.name] instanceof Date ? new Date(row[f.name]) : row[f.name];
  for (const [k, v] of Object.entries(include ?? {})) {
    if (!v) continue;
    if (k === '_count') { out._count = count(model, row, (v as any).select); continue; }
    out[k] = shapeRel(model, row, model.fields[k], v);
  }
  return out;
}
function count(model: Model, row: Row, sel: any) {
  const c: Row = {};
  for (const k of Object.keys(sel ?? {})) c[k] = (related(model, row, model.fields[k]) as Row[]).length;
  return c;
}
function shapeRel(model: Model, row: Row, f: Field, v: any) {
  const target = models[f.rel!.target], r = related(model, row, f), a = v === true ? {} : v;
  if (Array.isArray(r)) {
    let rows = r.filter((x) => match(target, x, a.where));
    rows = sortRows(rows, a.orderBy);
    if (a.skip) rows = rows.slice(a.skip);
    if (a.take !== undefined) rows = rows.slice(0, a.take);
    return rows.map((x) => shape(target, x, a));
  }
  return r ? shape(target, r, a) : null;
}
function findRows(model: Model, args: any = {}) {
  let rows = T(model.name).filter((r) => match(model, r, args.where));
  rows = sortRows(rows, args.orderBy);
  if (args.distinct) {
    const seen = new Set<string>(), keys = [].concat(args.distinct);
    rows = rows.filter((r) => { const k = keys.map((x) => val(r[x])).join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
  }
  if (args.skip) rows = rows.slice(args.skip);
  if (args.take !== undefined) rows = args.take < 0 ? rows.slice(args.take) : rows.slice(0, args.take);
  return rows;
}

// ---------- escrita ----------
class PrismaError extends Error { constructor(public code: string, msg: string) { super(msg); } }
function defaults(model: Model, data: Row): Row {
  const row: Row = {};
  for (const f of Object.values(model.fields)) {
    if (f.rel) continue;
    if (data[f.name] !== undefined) { row[f.name] = data[f.name]; continue; }
    if (f.def === 'autoincrement()') row[f.name] = store.seq[model.name] = (store.seq[model.name] ?? 0) + 1;
    else if (f.def === 'now()') row[f.name] = new Date();
    else if (f.def !== undefined) row[f.name] = f.type === 'Int' || f.type === 'Float' ? Number(f.def) : f.type === 'Boolean' ? f.def === 'true' : f.def.replace(/^"|"$/g, '');
    else row[f.name] = null;
  }
  if (typeof row[model.idField] === 'number') store.seq[model.name] = Math.max(store.seq[model.name] ?? 0, row[model.idField]);
  return row;
}
function checkUnique(model: Model, row: Row, self?: Row) {
  for (const f of Object.values(model.fields))
    if ((f.unique || f.id) && row[f.name] != null && T(model.name).some((r) => r !== self && val(r[f.name]) === val(row[f.name])))
      throw new PrismaError('P2002', `Unique constraint failed on the fields: (\`${f.name}\`)`);
}
function apply(model: Model, row: Row, data: Row) {
  const next = { ...row };
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || model.fields[k]?.rel) continue;
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('increment' in v) next[k] = (row[k] ?? 0) + v.increment;
      else if ('decrement' in v) next[k] = (row[k] ?? 0) - v.decrement;
      else if ('multiply' in v) next[k] = (row[k] ?? 0) * v.multiply;
      else if ('set' in v) next[k] = v.set;
      else next[k] = v;
    } else next[k] = v;
  }
  checkUnique(model, next, row);
  Object.assign(row, next);
  return row;
}

let changed: (() => void) | null = null;
export const onChange = (fn: () => void) => (changed = fn);
const touched = () => { saveStore(); changed?.(); };

function delegate(model: Model) {
  const one = (args: any) => findRows(model, args)[0];
  const notFound = () => new PrismaError('P2025', `No ${model.name} found`);
  return {
    findMany: async (a: any = {}) => findRows(model, a).map((r) => shape(model, r, a)),
    findFirst: async (a: any = {}) => { const r = one(a); return r ? shape(model, r, a) : null; },
    findUnique: async (a: any = {}) => { const r = one(a); return r ? shape(model, r, a) : null; },
    findFirstOrThrow: async (a: any = {}) => { const r = one(a); if (!r) throw notFound(); return shape(model, r, a); },
    findUniqueOrThrow: async (a: any = {}) => { const r = one(a); if (!r) throw notFound(); return shape(model, r, a); },
    count: async (a: any = {}) => findRows(model, a).length,
    create: async (a: any) => { const row = defaults(model, a.data); checkUnique(model, row); T(model.name).push(row); touched(); return shape(model, row, a); },
    createMany: async (a: any) => { for (const d of [].concat(a.data)) { const row = defaults(model, d); checkUnique(model, row); T(model.name).push(row); } touched(); return { count: [].concat(a.data).length }; },
    update: async (a: any) => { const r = one({ where: a.where }); if (!r) throw notFound(); apply(model, r, a.data); touched(); return shape(model, r, a); },
    updateMany: async (a: any) => { const rows = findRows(model, { where: a.where }); rows.forEach((r) => apply(model, r, a.data)); touched(); return { count: rows.length }; },
    upsert: async (a: any) => {
      const r = one({ where: a.where });
      if (r) apply(model, r, a.update); else T(model.name).push(defaults(model, a.create));
      touched();
      return shape(model, r ?? one({ where: a.where }), a);
    },
    delete: async (a: any) => { const r = one({ where: a.where }); if (!r) throw notFound(); store.tables[model.name] = T(model.name).filter((x) => x !== r); touched(); return shape(model, r, a); },
    deleteMany: async (a: any = {}) => { const rows = new Set(findRows(model, a)); store.tables[model.name] = T(model.name).filter((x) => !rows.has(x)); touched(); return { count: rows.size }; },
    aggregate: async (a: any = {}) => {
      const rows = findRows(model, a), out: Row = {};
      for (const op of ['_sum', '_avg', '_min', '_max'] as const) {
        if (!a[op]) continue;
        out[op] = {};
        for (const k of Object.keys(a[op])) {
          const vs = rows.map((r) => r[k]).filter((v) => v != null);
          out[op][k] = !vs.length ? null : op === '_sum' ? vs.reduce((s, v) => s + v, 0) : op === '_avg' ? vs.reduce((s, v) => s + v, 0) / vs.length : op === '_min' ? Math.min(...vs) : Math.max(...vs);
        }
      }
      if (a._count) out._count = rows.length;
      return out;
    },
  };
}

// ---------- cliente ----------
export class PrismaClient {
  [k: string]: any;
  constructor() {
    for (const m of Object.values(models)) this[m.key] = delegate(m);
  }
  async $connect() {}
  async $disconnect() {}
  async $executeRawUnsafe(): Promise<never> { throw new PrismaError('DEMO', 'Indisponível no modo demo'); }
  async $queryRawUnsafe(): Promise<never> { throw new PrismaError('DEMO', 'Indisponível no modo demo'); }
  async $transaction(arg: any) {
    const snap = JSON.stringify(store, function (k, v) { const raw = (this as any)[k]; return raw instanceof Date ? { $d: raw.getTime() } : v; });
    try {
      return Array.isArray(arg) ? await Promise.all(arg) : await arg(this);
    } catch (e) {
      store = JSON.parse(snap, reviveDates); // desfaz, como o banco faria
      throw e;
    }
  }
}
export const Prisma = { PrismaClientKnownRequestError: PrismaError };
export default { PrismaClient, Prisma };

import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Addon, VariantGroup } from '@rota/shared';
import { api } from '../lib/api';
import { useMenu } from '../lib/queries';
import { toast } from '../lib/toast';
import type { Category, Product } from '../lib/types';
import { Empty, Field, Modal, Money, PageHeader, Spinner } from '../components/ui';
import { MoneyInput } from '../components/MoneyInput';

type Draft = Omit<Product, 'id' | 'lowStock'> & { id?: number };
const blank = (categoryId: number, sectorId: number): Draft => ({
  name: '',
  description: '',
  price: 0,
  photoUrl: null,
  categoryId,
  sectorId,
  active: true,
  featured: false,
  trackStock: false,
  stock: 0,
  minStock: 0,
  recipe: '',
  variants: [],
  addons: [],
});

export default function CardapioPage() {
  const { data, isLoading } = useMenu();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<number | 'all'>('all');
  const [editing, setEditing] = useState<Draft | null>(null);
  const [catEdit, setCatEdit] = useState<Partial<Category> | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['menu'] });
  const toggle = useMutation({
    mutationFn: (p: Product) => api.patch(`/menu/products/${p.id}/active`, { active: !p.active }),
    onSuccess: refresh,
  });

  const list = useMemo(
    () => (data?.products ?? []).filter((p) => (cat === 'all' || p.categoryId === cat) && p.name.toLowerCase().includes(q.toLowerCase())),
    [data, q, cat],
  );
  if (isLoading || !data) return <Spinner />;
  const low = data.products.filter((p) => p.lowStock);

  return (
    <>
      <PageHeader kicker="Do café da manhã ao churrasco" title="Cardápio">
        <button className="btn-ghost" onClick={() => api.download('/menu/export.csv', 'cardapio-rota304.csv')}>
          ⬇ Exportar CSV
        </button>
        <button className="btn-ghost" onClick={() => setImportOpen(true)}>
          ⬆ Importar CSV
        </button>
        <button className="btn-ghost" onClick={() => setCatEdit({ name: '', icon: '🍽️', order: data.categories.length })}>
          + Categoria
        </button>
        <button className="btn-primary" onClick={() => setEditing(blank(data.categories[0]?.id, data.sectors[0]?.id))}>
          + Produto
        </button>
      </PageHeader>

      {low.length > 0 && (
        <div role="alert" className="card mb-4 border-l-4 border-warning p-3 text-sm">
          ⚠️ <b>Estoque baixo:</b> {low.map((p) => `${p.name} (${p.stock})`).join(', ')}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <input
          className="min-w-[220px] flex-1"
          placeholder="🔎 Buscar produto…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Buscar produto"
        />
        <button className={cat === 'all' ? 'btn-primary' : 'btn-ghost'} onClick={() => setCat('all')}>
          Todas
        </button>
        {data.categories.map((c) => (
          <span key={c.id} className="flex">
            <button className={`${cat === c.id ? 'btn-primary' : 'btn-ghost'} rounded-r-none`} onClick={() => setCat(c.id)}>
              {c.icon} {c.name}
            </button>
            <button className="btn-ghost rounded-l-none !px-2" aria-label={`Editar categoria ${c.name}`} onClick={() => setCatEdit(c)}>
              ✎
            </button>
          </span>
        ))}
      </div>

      {list.length === 0 ? (
        <Empty title="Nenhum produto por aqui" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => {
            const sector = data.sectors.find((s) => s.id === p.sectorId);
            return (
              <article key={p.id} className={`card flex gap-3 p-3 ${p.active ? '' : 'opacity-60'}`}>
                <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded bg-surface-2 text-3xl">
                  {p.photoUrl ? (
                    <img src={p.photoUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    data.categories.find((c) => c.id === p.categoryId)?.icon
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="truncate font-head text-lg">
                      {p.featured && <span title="Destaque">⭐ </span>}
                      {p.name}
                    </h3>
                    <Money v={p.price} className="text-primary" />
                  </div>
                  <p className="line-clamp-2 text-sm text-muted">{p.description}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="chip bg-surface-2">
                      {sector?.icon} {sector?.name}
                    </span>
                    {!p.active && <span className="chip bg-danger text-brand-cream">Pausado</span>}
                    {p.trackStock && (
                      <span className={`chip ${p.lowStock ? 'bg-warning text-brand-asphalt' : 'bg-surface-2'}`}>Estoque: {p.stock}</span>
                    )}
                    {p.variants.length > 0 && <span className="chip bg-surface-2">{p.variants.length} variação(ões)</span>}
                    <span className="ml-auto flex gap-1">
                      <button className="btn-ghost !min-h-[36px] !px-2 text-xs" onClick={() => toggle.mutate(p)}>
                        {p.active ? 'Pausar' : 'Ativar'}
                      </button>
                      <button className="btn-ghost !min-h-[36px] !px-2 text-xs" onClick={() => setEditing(p)}>
                        Editar
                      </button>
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editing && <ProductModal draft={editing} onClose={() => setEditing(null)} onSaved={refresh} />}
      {catEdit && <CategoryModal cat={catEdit} onClose={() => setCatEdit(null)} onSaved={refresh} />}
      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} onDone={refresh} />
    </>
  );
}

function ProductModal({ draft, onClose, onSaved }: { draft: Draft; onClose: () => void; onSaved: () => void }) {
  const { data } = useMenu();
  const [d, setD] = useState<Draft>(draft);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const save = useMutation({
    mutationFn: () => {
      const { id, ...body } = d;
      return id ? api.put(`/menu/products/${id}`, body) : api.post('/menu/products', body);
    },
    onSuccess: () => {
      toast('Produto salvo ✔', 'success');
      onSaved();
      onClose();
    },
  });
  const del = useMutation({
    mutationFn: () => api.del(`/menu/products/${d.id}`),
    onSuccess: () => {
      toast('Produto excluído', 'success');
      onSaved();
      onClose();
    },
  });
  const upload = async (f?: File) => {
    if (!f) return;
    const dataUrl = await new Promise<string>((r) => {
      const fr = new FileReader();
      fr.onload = () => r(String(fr.result));
      fr.readAsDataURL(f);
    });
    const { url } = await api.post<{ url: string }>('/menu/upload', { dataUrl });
    set('photoUrl', url);
  };
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={d.id ? `Editar: ${draft.name}` : 'Novo produto'}
      footer={
        <>
          {d.id && (
            <button className="btn-danger mr-auto" onClick={() => confirm('Excluir este produto?') && del.mutate()}>
              Excluir
            </button>
          )}
          <button className="btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? 'Salvando…' : 'Salvar'}
          </button>
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Nome">
          <input value={d.name} onChange={(e) => set('name', e.target.value)} required />
        </Field>
        <Field label="Preço (R$)">
          <MoneyInput value={d.price} onChange={(v) => set('price', v)} />
        </Field>
        <Field label="Categoria">
          <select value={d.categoryId} onChange={(e) => set('categoryId', +e.target.value)}>
            {data?.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Setor de produção">
          <select value={d.sectorId} onChange={(e) => set('sectorId', +e.target.value)}>
            {data?.sectors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.icon} {s.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="md:col-span-2">
          <Field label="Descrição">
            <textarea rows={2} value={d.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
        </div>
        <Field label="Foto">
          <div className="flex items-center gap-3">
            {d.photoUrl && <img src={d.photoUrl} alt="" className="h-14 w-14 rounded object-cover" />}
            <input type="file" accept="image/*" onChange={(e) => void upload(e.target.files?.[0])} />
          </div>
        </Field>
        <div className="flex flex-wrap items-center gap-5 pt-6">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={d.active} onChange={(e) => set('active', e.target.checked)} /> Ativo
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={d.featured} onChange={(e) => set('featured', e.target.checked)} /> Destaque
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={d.trackStock} onChange={(e) => set('trackStock', e.target.checked)} /> Controlar estoque
          </label>
        </div>
        {d.trackStock && (
          <>
            <Field label="Estoque atual">
              <input type="number" value={d.stock} onChange={(e) => set('stock', +e.target.value)} />
            </Field>
            <Field label="Alerta quando chegar em">
              <input type="number" value={d.minStock} onChange={(e) => set('minStock', +e.target.value)} />
            </Field>
          </>
        )}
        <div className="md:col-span-2">
          <VariantsEditor value={d.variants} onChange={(v) => set('variants', v)} />
        </div>
        <div className="md:col-span-2">
          <AddonsEditor value={d.addons} onChange={(v) => set('addons', v)} />
        </div>
        <div className="md:col-span-2">
          <Field label="Ficha técnica (ingredientes, gramagens, preparo)">
            <textarea rows={3} value={d.recipe} onChange={(e) => set('recipe', e.target.value)} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function VariantsEditor({ value, onChange }: { value: VariantGroup[]; onChange: (v: VariantGroup[]) => void }) {
  const upd = (i: number, g: VariantGroup) => onChange(value.map((x, k) => (k === i ? g : x)));
  return (
    <fieldset className="rounded border border-border p-3">
      <legend className="px-1 font-head">
        Variações <span className="text-xs text-muted">(tamanho, ponto da carne… cliente escolhe uma por grupo)</span>
      </legend>
      {value.map((g, i) => (
        <div key={i} className="mb-3 rounded bg-surface-2/40 p-2">
          <div className="flex gap-2">
            <input
              className="flex-1"
              placeholder="Grupo (ex.: Ponto)"
              value={g.name}
              onChange={(e) => upd(i, { ...g, name: e.target.value })}
            />
            <button className="btn-ghost" onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label="Remover grupo">
              🗑
            </button>
          </div>
          {g.choices.map((c, j) => (
            <div key={j} className="mt-2 flex gap-2 pl-4">
              <input
                className="flex-1"
                placeholder="Opção"
                value={c.name}
                onChange={(e) => upd(i, { ...g, choices: g.choices.map((x, k) => (k === j ? { ...x, name: e.target.value } : x)) })}
              />
              <span className="self-center text-xs text-muted">+/− R$</span>
              <MoneyInput
                className="w-24"
                value={c.priceDelta}
                onChange={(v) => upd(i, { ...g, choices: g.choices.map((x, k) => (k === j ? { ...x, priceDelta: v } : x)) })}
              />
              <button
                className="btn-ghost"
                aria-label="Remover opção"
                onClick={() => upd(i, { ...g, choices: g.choices.filter((_, k) => k !== j) })}
              >
                ✕
              </button>
            </div>
          ))}
          <button className="btn-ghost ml-4 mt-2" onClick={() => upd(i, { ...g, choices: [...g.choices, { name: '', priceDelta: 0 }] })}>
            + opção
          </button>
        </div>
      ))}
      <button className="btn-ghost" onClick={() => onChange([...value, { name: '', choices: [{ name: '', priceDelta: 0 }] }])}>
        + grupo de variação
      </button>
    </fieldset>
  );
}

function AddonsEditor({ value, onChange }: { value: Addon[]; onChange: (v: Addon[]) => void }) {
  return (
    <fieldset className="rounded border border-border p-3">
      <legend className="px-1 font-head">
        Adicionais <span className="text-xs text-muted">(cliente pode marcar vários)</span>
      </legend>
      {value.map((a, i) => (
        <div key={i} className="mb-2 flex gap-2">
          <input
            className="flex-1"
            placeholder="Ex.: Ovo"
            value={a.name}
            onChange={(e) => onChange(value.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))}
          />
          <MoneyInput
            className="w-28"
            value={a.price}
            onChange={(v) => onChange(value.map((x, k) => (k === i ? { ...x, price: v } : x)))}
          />
          <button className="btn-ghost" aria-label="Remover adicional" onClick={() => onChange(value.filter((_, k) => k !== i))}>
            ✕
          </button>
        </div>
      ))}
      <button className="btn-ghost" onClick={() => onChange([...value, { name: '', price: 0 }])}>
        + adicional
      </button>
    </fieldset>
  );
}

function CategoryModal({ cat, onClose, onSaved }: { cat: Partial<Category>; onClose: () => void; onSaved: () => void }) {
  const [c, setC] = useState(cat);
  const save = useMutation({
    mutationFn: () => (c.id ? api.put(`/menu/categories/${c.id}`, c) : api.post('/menu/categories', c)),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  const del = useMutation({
    mutationFn: () => api.del(`/menu/categories/${c.id}`),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={c.id ? 'Editar categoria' : 'Nova categoria'}
      footer={
        <>
          {c.id && (
            <button className="btn-danger mr-auto" onClick={() => del.mutate()}>
              Excluir
            </button>
          )}
          <button className="btn-primary" onClick={() => save.mutate()}>
            Salvar
          </button>
        </>
      }
    >
      <div className="grid grid-cols-[80px_1fr_90px] gap-3">
        <Field label="Ícone">
          <input value={c.icon} onChange={(e) => setC({ ...c, icon: e.target.value })} />
        </Field>
        <Field label="Nome">
          <input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} autoFocus />
        </Field>
        <Field label="Ordem">
          <input type="number" value={c.order} onChange={(e) => setC({ ...c, order: +e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

function ImportModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [result, setResult] = useState<{ created: number; updated: number; errors: string[] } | null>(null);
  const run = async (f?: File) => {
    if (!f) return;
    const r = await api.post<typeof result>('/menu/import', { csv: await f.text() });
    setResult(r);
    onDone();
  };
  return (
    <Modal
      open={open}
      onClose={() => {
        setResult(null);
        onClose();
      }}
      title="Importar cardápio (CSV)"
    >
      <p className="mb-3 text-sm text-muted">
        Use o mesmo formato do arquivo exportado (separador <b>;</b>). Colunas obrigatórias: <code>nome; categoria; preco</code>. Produtos
        com o mesmo nome são atualizados.
      </p>
      <input
        type="file"
        accept=".csv,text/csv"
        onChange={(e) => void run(e.target.files?.[0]).catch((err) => toast(err.message, 'error'))}
      />
      {result && (
        <div className="mt-4 text-sm">
          <p>
            ✔ {result.created} criado(s), {result.updated} atualizado(s)
          </p>
          {result.errors.map((e) => (
            <p key={e} className="text-danger">
              {e}
            </p>
          ))}
        </div>
      )}
    </Modal>
  );
}

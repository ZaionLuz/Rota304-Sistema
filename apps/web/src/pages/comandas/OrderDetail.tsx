import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { can, formatBRL, TICKET_LABEL, type TicketStatus } from '@rota/shared';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useMenu, useOpenOrders } from '../../lib/queries';
import { useLiveInvalidate } from '../../lib/socket';
import { elapsed, useNow } from '../../lib/time';
import { toast } from '../../lib/toast';
import type { Order, OrderItem, Product } from '../../lib/types';
import { Field, Modal, Money, Spinner, Tabs } from '../../components/ui';
import { requestManagerAuth } from '../../components/ManagerAuth';
import { orderTitle } from './OrderList';

export function useOrder(id: number) {
  useLiveInvalidate(['orders', 'kitchen'], [['order', String(id)]]);
  return useQuery({ queryKey: ['order', String(id)], queryFn: () => api.get<Order>(`/orders/${id}`) });
}

export default function OrderDetail() {
  const id = Number(useParams().id);
  const { data: order, isLoading, error } = useOrder(id);
  const qc = useQueryClient();
  const nav = useNavigate();
  const role = useAuth((s) => s.user?.role);
  const [tab, setTab] = useState<'cardapio' | 'comanda'>('cardapio');
  const [picking, setPicking] = useState<Product | null>(null);
  const [action, setAction] = useState<null | 'transfer' | 'split' | 'cancel'>(null);
  const now = useNow(30000);
  const setOrder = (o: Order) => qc.setQueryData(['order', String(id)], o);

  const add = useMutation({
    mutationFn: (body: { productId: number; qty: number; notes?: string; variants?: Record<string, string>; addons?: string[] }) =>
      api.post<Order & { queued?: boolean }>(`/orders/${id}/items`, body, { queueable: true }),
    onSuccess: (o, b) => {
      if (o.queued) return;
      setOrder(o);
      toast(`+ ${o.items.findLast((i) => i.productId === b.productId)?.name ?? 'item'}`, 'success');
    },
  });
  const send = useMutation({
    mutationFn: () => api.post<{ order: Order; tickets: number[] }>(`/orders/${id}/send`, {}, { queueable: true }),
    onSuccess: (r) => {
      if ('queued' in r) return;
      setOrder(r.order);
      toast(`🔥 Enviado para produção (${r.tickets.length} setor(es))`, 'success');
    },
  });

  if (isLoading) return <Spinner />;
  if (error || !order) return <p className="text-danger">{(error as Error)?.message ?? 'Comanda não encontrada'}</p>;
  if (order.status !== 'OPEN')
    return (
      <div className="card p-6 text-center">
        <p className="mb-3">
          Esta comanda está <b>{order.status === 'CLOSED' ? 'fechada' : 'cancelada/unificada'}</b>.
        </p>
        <Link className="btn-ghost" to="/comandas">
          Voltar
        </Link>
      </div>
    );
  const pending = order.items.filter((i) => i.status === 'PENDING');

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link to={order.table ? '/mesas' : '/comandas'} className="btn-ghost !px-3" aria-label="Voltar">
          ←
        </Link>
        <div>
          <h1 className="font-display text-4xl leading-none">{orderTitle(order)}</h1>
          <p className="text-sm text-muted">
            #{order.id} · 👥 {order.people} · ⏱ {elapsed(order.openedAt, now)} · 🧑‍🍳 {order.waiter.name}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => setAction('transfer')}>
            Transferir itens
          </button>
          <button className="btn-ghost" onClick={() => setAction('split')}>
            Dividir comanda
          </button>
          <button className="btn-ghost text-danger" onClick={() => setAction('cancel')}>
            Cancelar
          </button>
          {can(role, 'comandas.fechar') && (
            <button className="btn-primary" onClick={() => nav(`/comandas/${id}/fechar`)}>
              💰 Fechar conta (F12)
            </button>
          )}
        </div>
      </div>

      <div className="md:hidden">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'cardapio', label: '📋 Cardápio' },
            { value: 'comanda', label: `🧾 Comanda (${order.items.filter((i) => i.status !== 'CANCELED').length})` },
          ]}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-[1fr_380px]">
        <div className={`min-w-0 ${tab === 'cardapio' ? '' : 'hidden md:block'}`}>
          <ProductPicker onPick={(p) => (p.variants.length || p.addons.length ? setPicking(p) : add.mutate({ productId: p.id, qty: 1 }))} />
        </div>
        <aside
          className={`${tab === 'comanda' ? '' : 'hidden md:flex'} card flex min-w-0 flex-col md:sticky md:top-20 md:max-h-[calc(100dvh-7rem)]`}
        >
          <ItemsList order={order} onChange={setOrder} />
          <div className="border-t border-border p-4">
            <div className="mb-3 flex justify-between text-sm">
              <span className="text-muted">Subtotal</span>
              <Money v={order.totals.subtotal} />
            </div>
            {order.totals.service > 0 && (
              <div className="mb-3 flex justify-between text-sm">
                <span className="text-muted">Serviço ({order.serviceRate / 100}%)</span>
                <Money v={order.totals.service} />
              </div>
            )}
            <div className="mb-4 flex items-baseline justify-between">
              <span className="font-head text-lg">Total parcial</span>
              <Money v={order.totals.total} className="text-2xl text-primary" />
            </div>
            <button
              className="btn-primary !min-h-[56px] w-full text-base"
              disabled={!pending.length || send.isPending}
              onClick={() => send.mutate()}
            >
              {send.isPending
                ? 'Enviando…'
                : pending.length
                  ? `🔥 Enviar para produção (${pending.reduce((s, i) => s + i.qty, 0)})`
                  : 'Tudo enviado ✔'}
            </button>
          </div>
        </aside>
      </div>

      {picking && (
        <ItemOptionsModal
          p={picking}
          onClose={() => setPicking(null)}
          onAdd={(b) => {
            add.mutate(b);
            setPicking(null);
          }}
        />
      )}
      {action === 'transfer' && <MoveItemsModal order={order} mode="transfer" onClose={() => setAction(null)} onDone={setOrder} />}
      {action === 'split' && <MoveItemsModal order={order} mode="split" onClose={() => setAction(null)} onDone={setOrder} />}
      {action === 'cancel' && <CancelOrderModal order={order} onClose={() => setAction(null)} />}
      <KeyboardClose id={id} enabled={can(role, 'comandas.fechar')} />
    </div>
  );
}

function KeyboardClose({ id, enabled }: { id: number; enabled: boolean }) {
  const nav = useNavigate();
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (enabled && e.key === 'F12') {
        e.preventDefault();
        nav(`/comandas/${id}/fechar`);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [id, enabled, nav]);
  return null;
}

function ProductPicker({ onPick }: { onPick: (p: Product) => void }) {
  const { data } = useMenu();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<number | 'top'>('top');
  if (!data) return <Spinner />;
  const term = q.trim().toLowerCase();
  const list = data.products.filter(
    (p) => p.active && (term ? p.name.toLowerCase().includes(term) : cat === 'top' ? p.featured : p.categoryId === cat),
  );
  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        placeholder="🔎 Buscar no cardápio… (ex.: pica)"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Buscar produto"
        className="!min-h-[52px] text-lg"
      />
      {!term && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button className={`${cat === 'top' ? 'btn-primary' : 'btn-ghost'} whitespace-nowrap`} onClick={() => setCat('top')}>
            ⭐ Destaques
          </button>
          {data.categories.map((c) => (
            <button key={c.id} className={`${cat === c.id ? 'btn-primary' : 'btn-ghost'} whitespace-nowrap`} onClick={() => setCat(c.id)}>
              {c.icon} {c.name}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {list.map((p) => (
          <button
            key={p.id}
            onClick={() => onPick(p)}
            className="card flex min-h-[92px] flex-col justify-between p-3 text-left transition hover:border-primary active:scale-[0.98]"
          >
            <span className="font-head leading-tight">{p.name}</span>
            <span className="mt-1 flex items-center justify-between text-sm">
              <Money v={p.price} className="text-primary" />
              {(p.variants.length > 0 || p.addons.length > 0) && <span className="text-xs text-muted">opções ›</span>}
              {p.trackStock && <span className={`text-xs ${p.lowStock ? 'text-warning' : 'text-muted'}`}>{p.stock} un</span>}
            </span>
          </button>
        ))}
        {!list.length && <p className="col-span-full p-6 text-center text-muted">Nada encontrado.</p>}
      </div>
    </div>
  );
}

function ItemOptionsModal({
  p,
  onClose,
  onAdd,
}: {
  p: Product;
  onClose: () => void;
  onAdd: (b: { productId: number; qty: number; notes: string; variants: Record<string, string>; addons: string[] }) => void;
}) {
  const [variants, setV] = useState<Record<string, string>>(Object.fromEntries(p.variants.map((g) => [g.name, g.choices[0]?.name])));
  const [addons, setA] = useState<string[]>([]);
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState('');
  const unit =
    p.price +
    p.variants.reduce((s, g) => s + (g.choices.find((c) => c.name === variants[g.name])?.priceDelta ?? 0), 0) +
    p.addons.filter((a) => addons.includes(a.name)).reduce((s, a) => s + a.price, 0);
  return (
    <Modal
      open
      onClose={onClose}
      title={p.name}
      footer={
        <button className="btn-primary w-full !min-h-[52px]" onClick={() => onAdd({ productId: p.id, qty, notes, variants, addons })}>
          Adicionar {qty}× · {formatBRL(unit * qty)}
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        {p.variants.map((g) => (
          <fieldset key={g.name}>
            <legend className="mb-2 font-head">{g.name}</legend>
            <div className="flex flex-wrap gap-2">
              {g.choices.map((c) => (
                <button
                  key={c.name}
                  aria-pressed={variants[g.name] === c.name}
                  className={variants[g.name] === c.name ? 'btn-primary' : 'btn-ghost'}
                  onClick={() => setV({ ...variants, [g.name]: c.name })}
                >
                  {c.name}
                  {c.priceDelta !== 0 && ` (${c.priceDelta > 0 ? '+' : '−'}${formatBRL(Math.abs(c.priceDelta))})`}
                </button>
              ))}
            </div>
          </fieldset>
        ))}
        {p.addons.length > 0 && (
          <fieldset>
            <legend className="mb-2 font-head">Adicionais</legend>
            <div className="flex flex-wrap gap-2">
              {p.addons.map((a) => (
                <button
                  key={a.name}
                  aria-pressed={addons.includes(a.name)}
                  className={addons.includes(a.name) ? 'btn-primary' : 'btn-ghost'}
                  onClick={() => setA(addons.includes(a.name) ? addons.filter((x) => x !== a.name) : [...addons, a.name])}
                >
                  + {a.name} ({formatBRL(a.price)})
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <Field label="Observações">
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder='Ex.: "sem cebola"' />
        </Field>
        <QuickNotes onPick={(n) => setNotes(notes ? `${notes}, ${n}` : n)} />
        <QtyStepper value={qty} onChange={setQty} />
      </div>
    </Modal>
  );
}

const QuickNotes = ({ onPick }: { onPick: (n: string) => void }) => (
  <div className="flex flex-wrap gap-1.5">
    {['sem cebola', 'sem sal', 'bem passado', 'pouco gelo', 'sem gelo', 'para viagem', 'caprichado'].map((n) => (
      <button key={n} type="button" className="chip border border-border bg-surface-2 !py-2" onClick={() => onPick(n)}>
        {n}
      </button>
    ))}
  </div>
);

const QtyStepper = ({ value, onChange }: { value: number; onChange: (n: number) => void }) => (
  <div className="flex items-center gap-2" role="group" aria-label="Quantidade">
    <button className="btn-ghost !w-12" onClick={() => onChange(Math.max(1, value - 1))} aria-label="Diminuir">
      −
    </button>
    <span className="num w-10 text-center text-2xl">{value}</span>
    <button className="btn-ghost !w-12" onClick={() => onChange(Math.min(99, value + 1))} aria-label="Aumentar">
      +
    </button>
  </div>
);

function ItemsList({ order, onChange }: { order: Order; onChange: (o: Order) => void }) {
  const [editing, setEditing] = useState<OrderItem | null>(null);
  const ticketStatus = (i: OrderItem) => order.tickets.find((t) => t.id === i.ticketId)?.status as TicketStatus | undefined;
  const cancel = async (i: OrderItem) => {
    const reason = prompt(`Motivo do cancelamento de "${i.name}":`);
    if (!reason) return;
    const auth = await requestManagerAuth(`Cancelar ${i.qty}× ${i.name} — motivo: ${reason}`);
    if (!auth) return;
    try {
      onChange(await api.post<Order>(`/orders/${order.id}/items/${i.id}/cancel`, { reason, auth }));
      toast('Item cancelado', 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };
  const remove = async (i: OrderItem) => onChange(await api.del<Order>(`/orders/${order.id}/items/${i.id}`));
  if (!order.items.length) return <p className="flex-1 p-6 text-center text-muted">Comanda vazia. Toque nos produtos para lançar.</p>;
  return (
    <ul className="flex-1 divide-y divide-border overflow-y-auto">
      {order.items.map((i) => {
        const st = ticketStatus(i);
        const canceled = i.status === 'CANCELED';
        return (
          <li key={i.id} className={`flex gap-3 p-3 ${canceled ? 'opacity-50' : ''}`}>
            <span className="num w-8 text-lg font-bold text-primary">{i.qty}×</span>
            <div className="min-w-0 flex-1">
              <p className={`font-medium ${canceled ? 'line-through' : ''}`}>{i.name}</p>
              {i.options.map((o) => (
                <p key={o.label} className="text-xs text-muted">
                  {o.label}
                </p>
              ))}
              {i.notes && <p className="text-xs text-accent">📝 {i.notes}</p>}
              {canceled && <p className="text-xs text-danger">Cancelado: {i.cancelReason}</p>}
              <div className="mt-1 flex items-center gap-2">
                {i.status === 'PENDING' && <span className="chip bg-status-AGUARDANDO text-brand-asphalt">Não enviado</span>}
                {st && !canceled && (
                  <span className={`chip ${st === 'READY' ? 'bg-status-PRONTO text-brand-asphalt' : 'bg-surface-2'}`}>
                    {TICKET_LABEL[st]}
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-col items-end gap-1">
              <Money v={i.unitPrice * i.qty} className="text-sm" />
              {i.status === 'PENDING' && (
                <span className="flex gap-1">
                  <button className="btn-ghost !min-h-[36px] !px-2 text-xs" onClick={() => setEditing(i)}>
                    Editar
                  </button>
                  <button className="btn-ghost !min-h-[36px] !px-2 text-xs" onClick={() => void remove(i)} aria-label={`Remover ${i.name}`}>
                    🗑
                  </button>
                </span>
              )}
              {i.status === 'SENT' && (
                <button className="btn-ghost !min-h-[36px] !px-2 text-xs text-danger" onClick={() => void cancel(i)}>
                  Cancelar
                </button>
              )}
            </div>
          </li>
        );
      })}
      {editing && <EditItemModal order={order} item={editing} onClose={() => setEditing(null)} onChange={onChange} />}
    </ul>
  );
}

function EditItemModal({
  order,
  item,
  onClose,
  onChange,
}: {
  order: Order;
  item: OrderItem;
  onClose: () => void;
  onChange: (o: Order) => void;
}) {
  const [qty, setQty] = useState(item.qty);
  const [notes, setNotes] = useState(item.notes);
  const save = useMutation({
    mutationFn: () => api.patch<Order>(`/orders/${order.id}/items/${item.id}`, { qty, notes }),
    onSuccess: (o) => {
      onChange(o);
      onClose();
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={item.name}
      footer={
        <button className="btn-primary" onClick={() => save.mutate()}>
          Salvar
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        <QtyStepper value={qty} onChange={setQty} />
        <Field label="Observações">
          <input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <QuickNotes onPick={(n) => setNotes(notes ? `${notes}, ${n}` : n)} />
      </div>
    </Modal>
  );
}

function MoveItemsModal({
  order,
  mode,
  onClose,
  onDone,
}: {
  order: Order;
  mode: 'transfer' | 'split';
  onClose: () => void;
  onDone: (o: Order) => void;
}) {
  const { data: orders = [] } = useOpenOrders();
  const nav = useNavigate();
  const [ids, setIds] = useState<number[]>([]);
  const [target, setTarget] = useState<number | ''>('');
  const [name, setName] = useState('');
  const items = order.items.filter((i) => i.status !== 'CANCELED');
  const run = useMutation({
    mutationFn: () =>
      mode === 'transfer'
        ? api.post<Order>(`/orders/${order.id}/transfer-items`, { itemIds: ids, targetOrderId: target })
        : api.post<Order>(`/orders/${order.id}/split`, { itemIds: ids, customerName: name }),
    onSuccess: (o) => {
      onClose();
      if (mode === 'transfer') {
        onDone(o);
        toast('Itens transferidos ✔', 'success');
      } else {
        toast('Comanda dividida — nova conta criada', 'success');
        nav(`/comandas/${o.id}`);
      }
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={mode === 'transfer' ? 'Transferir itens' : 'Dividir comanda'}
      footer={
        <button
          className="btn-primary"
          disabled={!ids.length || (mode === 'transfer' ? !target : !name) || run.isPending}
          onClick={() => run.mutate()}
        >
          Confirmar
        </button>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">
          {mode === 'transfer'
            ? 'Selecione os itens e a comanda de destino.'
            : 'Os itens selecionados vão para uma conta separada (ex.: um cliente que vai pagar sozinho).'}
        </p>
        {items.map((i) => (
          <label key={i.id} className="flex items-center gap-3 rounded border border-border p-2 text-text">
            <input
              type="checkbox"
              checked={ids.includes(i.id)}
              onChange={() => setIds(ids.includes(i.id) ? ids.filter((x) => x !== i.id) : [...ids, i.id])}
            />
            <span className="flex-1">
              {i.qty}× {i.name}
            </span>
            <Money v={i.qty * i.unitPrice} />
          </label>
        ))}
        {mode === 'transfer' ? (
          <Field label="Comanda de destino">
            <select value={target} onChange={(e) => setTarget(+e.target.value)}>
              <option value="">Selecione…</option>
              {orders
                .filter((o) => o.id !== order.id)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {orderTitle(o)} (#{o.id})
                  </option>
                ))}
            </select>
          </Field>
        ) : (
          <Field label="Nome de quem vai pagar essa parte">
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
      </div>
    </Modal>
  );
}

function CancelOrderModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const nav = useNavigate();
  const [reason, setReason] = useState('');
  const hasSent = order.items.some((i) => i.status === 'SENT');
  const run = useMutation({
    mutationFn: async () => {
      const auth = hasSent ? await requestManagerAuth(`Cancelar a comanda inteira (${orderTitle(order)})`) : undefined;
      if (hasSent && !auth) throw new Error('Autorização cancelada');
      return api.post(`/orders/${order.id}/cancel`, { reason, auth });
    },
    onSuccess: () => {
      toast('Comanda cancelada', 'success');
      nav('/mesas');
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title="Cancelar comanda"
      footer={
        <button className="btn-danger" disabled={reason.length < 3 || run.isPending} onClick={() => run.mutate()}>
          Cancelar comanda
        </button>
      }
    >
      <p className="mb-3 text-sm text-muted">
        {hasSent ? 'Há itens já enviados para produção — precisa da senha do gerente.' : 'Nenhum item foi enviado; a mesa será liberada.'}
      </p>
      <Field label="Motivo">
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: aberta por engano" autoFocus />
      </Field>
    </Modal>
  );
}

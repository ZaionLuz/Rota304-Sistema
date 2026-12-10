import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { ORDER_TYPE_LABEL, type OrderType } from '@rota/shared';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useOpenOrders } from '../../lib/queries';
import { elapsed, useNow } from '../../lib/time';
import type { Order } from '../../lib/types';
import { Empty, Field, Modal, Money, PageHeader, Spinner, Tabs } from '../../components/ui';

export const orderTitle = (o: Pick<Order, 'type' | 'table' | 'customerName' | 'id'>) =>
  o.type === 'MESA' && o.table ? `Mesa ${o.table.number}` : `${ORDER_TYPE_LABEL[o.type]} · ${o.customerName ?? `#${o.id}`}`;

export default function OrderList() {
  const { data, isLoading } = useOpenOrders();
  const me = useAuth((s) => s.user);
  const [filter, setFilter] = useState<'todas' | 'minhas'>(me?.role === 'GARCOM' ? 'minhas' : 'todas');
  const [newOpen, setNewOpen] = useState(false);
  const now = useNow(30000);
  if (isLoading || !data) return <Spinner />;
  const list = data.filter((o) => filter === 'todas' || o.waiterId === me?.id);
  return (
    <>
      <PageHeader kicker="Tudo que está rodando" title="Comandas abertas">
        <Tabs
          value={filter}
          onChange={setFilter}
          items={[
            { value: 'minhas', label: 'Minhas' },
            { value: 'todas', label: 'Todas' },
          ]}
        />
        <button className="btn-primary" onClick={() => setNewOpen(true)}>
          + Comanda avulsa
        </button>
      </PageHeader>
      {list.length === 0 ? (
        <Empty icon="🧾" title="Nenhuma comanda aberta">
          Abra uma mesa no mapa ou crie uma comanda avulsa.
        </Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((o) => {
            const pending = o.items.filter((i) => i.status === 'PENDING').length;
            const ready = o.tickets.filter((t) => t.status === 'READY').length;
            return (
              <Link key={o.id} to={`/comandas/${o.id}`} className="card flex flex-col gap-2 p-4 transition hover:border-primary">
                <div className="flex items-start justify-between">
                  <h2 className="font-display text-3xl leading-none">{orderTitle(o)}</h2>
                  <Money v={o.totals.total} className="text-lg text-primary" />
                </div>
                <p className="text-sm text-muted">
                  👥 {o.people} · ⏱ {elapsed(o.openedAt, now)} · 🧑‍🍳 {o.waiter.name} ·{' '}
                  {o.items.filter((i) => i.status !== 'CANCELED').length} itens
                </p>
                <div className="flex gap-2">
                  {pending > 0 && <span className="chip bg-status-AGUARDANDO text-brand-asphalt">{pending} não enviado(s)</span>}
                  {ready > 0 && <span className="chip animate-pulse bg-status-PRONTO text-brand-asphalt">{ready} pronto(s) p/ servir</span>}
                </div>
              </Link>
            );
          })}
        </div>
      )}
      <NewOrderModal open={newOpen} onClose={() => setNewOpen(false)} />
    </>
  );
}

function NewOrderModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const [type, setType] = useState<Exclude<OrderType, 'MESA'>>('BALCAO');
  const [name, setName] = useState('');
  const [people, setPeople] = useState(1);
  const create = useMutation({
    mutationFn: () => api.post<Order>('/orders', { type, customerName: name, people }),
    onSuccess: (o) => {
      onClose();
      setName('');
      nav(`/comandas/${o.id}`);
    },
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova comanda avulsa"
      footer={
        <button className="btn-primary" disabled={create.isPending} form="nova" type="submit">
          Abrir comanda
        </button>
      }
    >
      <form
        id="nova"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <Tabs
          value={type}
          onChange={setType}
          items={(['BALCAO', 'RETIRADA', 'DELIVERY'] as const).map((t) => ({ value: t, label: ORDER_TYPE_LABEL[t] }))}
        />
        <Field label="Nome do cliente">
          <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="Ex.: Caminhoneiro Zé" />
        </Field>
        <Field label="Pessoas">
          <input type="number" min={1} value={people} onChange={(e) => setPeople(+e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}

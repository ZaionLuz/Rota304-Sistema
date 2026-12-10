import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useTables } from '../lib/queries';
import { useLiveInvalidate } from '../lib/socket';
import { hhmm } from '../lib/time';
import { toast } from '../lib/toast';
import { Empty, Field, Modal, PageHeader, Spinner } from '../components/ui';

interface Reservation {
  id: number;
  name: string;
  phone: string;
  people: number;
  date: string;
  tableId: number | null;
  table: { number: number } | null;
  status: 'CONFIRMED' | 'SEATED' | 'CANCELED' | 'NO_SHOW';
  notes: string;
  late: boolean;
}
const STATUS = {
  CONFIRMED: ['Confirmada', 'bg-status-RESERVADA text-brand-cream'],
  SEATED: ['Chegou', 'bg-success text-brand-cream'],
  CANCELED: ['Cancelada', 'bg-surface-2'],
  NO_SHOW: ['Não veio', 'bg-danger text-brand-cream'],
} as const;
const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const phoneMask = (v: string) =>
  v
    .replace(/\D/g, '')
    .slice(0, 11)
    .replace(/^(\d{2})(\d)/, '($1) $2')
    .replace(/(\d)(\d{4})$/, '$1-$2');

export default function ReservasPage() {
  const [day, setDay] = useState(iso(new Date()));
  const [edit, setEdit] = useState<Partial<Reservation> | null>(null);
  const qc = useQueryClient();
  const nav = useNavigate();
  useLiveInvalidate(['reservations'], [['reservations']]);
  const { data, isLoading } = useQuery({
    queryKey: ['reservations', day],
    queryFn: () => api.get<Reservation[]>(`/reservations?from=${day}`),
  });
  const shift = (n: number) => {
    const d = new Date(day + 'T12:00:00');
    d.setDate(d.getDate() + n);
    setDay(iso(d));
  };
  const status = useMutation({
    mutationFn: ({ r, s }: { r: Reservation; s: Reservation['status'] }) => api.patch(`/reservations/${r.id}/status`, { status: s }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reservations'] }),
  });
  const arrive = useMutation({
    mutationFn: async (r: Reservation) => {
      if (!r.tableId) {
        await api.patch(`/reservations/${r.id}/status`, { status: 'SEATED' });
        return null;
      }
      return api.post<{ id: number }>('/orders', { type: 'MESA', tableId: r.tableId, people: r.people, customerName: r.name });
    },
    onSuccess: (o) => {
      qc.invalidateQueries({ queryKey: ['reservations'] });
      if (o) nav(`/comandas/${o.id}`);
      else toast('Chegada registrada — escolha a mesa no mapa', 'info');
    },
  });
  const active = data?.filter((r) => r.status === 'CONFIRMED') ?? [];
  return (
    <>
      <PageHeader kicker="A mesa te espera" title="Reservas">
        <button className="btn-primary" onClick={() => setEdit({ date: `${day}T19:00`, people: 2, name: '', phone: '', notes: '' })}>
          + Nova reserva
        </button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button className="btn-ghost" onClick={() => shift(-1)} aria-label="Dia anterior">
          ‹
        </button>
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Dia" />
        <button className="btn-ghost" onClick={() => shift(1)} aria-label="Próximo dia">
          ›
        </button>
        <button className="btn-ghost" onClick={() => setDay(iso(new Date()))}>
          Hoje
        </button>
        <span className="ml-auto text-sm text-muted">
          {active.length} confirmada(s) · {active.reduce((s, r) => s + r.people, 0)} pessoas
        </span>
      </div>
      {isLoading ? (
        <Spinner />
      ) : !data?.length ? (
        <Empty icon="📅" title="Nenhuma reserva neste dia" />
      ) : (
        <ul className="flex flex-col gap-2">
          {data.map((r) => (
            <li
              key={r.id}
              className={`card flex flex-wrap items-center gap-3 p-3 ${r.late ? 'border-danger' : ''} ${r.status === 'CANCELED' ? 'opacity-50' : ''}`}
            >
              <span className="num w-16 text-2xl font-bold text-primary">{hhmm(r.date)}</span>
              <div className="min-w-[180px] flex-1">
                <p className="font-head text-lg">
                  {r.name} <span className={`chip ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>{' '}
                  {r.late && <span className="chip animate-pulse bg-danger text-brand-cream">Atrasada</span>}
                </p>
                <p className="text-sm text-muted">
                  👥 {r.people} · 📞{' '}
                  <a className="underline" href={`tel:${r.phone.replace(/\D/g, '')}`}>
                    {r.phone}
                  </a>{' '}
                  · {r.table ? `Mesa ${r.table.number}` : 'Sem mesa definida'}
                  {r.notes && ` · 📝 ${r.notes}`}
                </p>
              </div>
              {r.status === 'CONFIRMED' && (
                <div className="flex flex-wrap gap-2">
                  <button className="btn-success" onClick={() => arrive.mutate(r)}>
                    Chegou
                  </button>
                  <button className="btn-ghost" onClick={() => setEdit({ ...r, date: `${iso(new Date(r.date))}T${hhmm(r.date)}` })}>
                    Editar
                  </button>
                  <button className="btn-ghost" onClick={() => status.mutate({ r, s: 'NO_SHOW' })}>
                    Não veio
                  </button>
                  <button
                    className="btn-ghost text-danger"
                    onClick={() => confirm('Cancelar a reserva?') && status.mutate({ r, s: 'CANCELED' })}
                  >
                    Cancelar
                  </button>
                </div>
              )}
              {r.status !== 'CONFIRMED' && (
                <button className="btn-ghost" onClick={() => status.mutate({ r, s: 'CONFIRMED' })}>
                  Desfazer
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {edit && <ReservationModal r={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function ReservationModal({ r, onClose }: { r: Partial<Reservation>; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: tables } = useTables();
  const [f, setF] = useState(r);
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: f.name,
        phone: f.phone,
        people: f.people,
        notes: f.notes ?? '',
        tableId: f.tableId || null,
        date: new Date(f.date!).toISOString(),
      };
      return f.id ? api.put(`/reservations/${f.id}`, body) : api.post('/reservations', body);
    },
    onSuccess: () => {
      toast('Reserva salva ✔', 'success');
      qc.invalidateQueries({ queryKey: ['reservations'] });
      onClose();
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={f.id ? 'Editar reserva' : 'Nova reserva'}
      footer={
        <button className="btn-primary" form="rv" disabled={save.isPending}>
          Salvar
        </button>
      }
    >
      <form
        id="rv"
        className="grid grid-cols-2 gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div className="col-span-2">
          <Field label="Nome">
            <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required autoFocus />
          </Field>
        </div>
        <Field label="Telefone">
          <input
            inputMode="tel"
            value={f.phone}
            onChange={(e) => setF({ ...f, phone: phoneMask(e.target.value) })}
            required
            placeholder="(88) 99999-9999"
          />
        </Field>
        <Field label="Pessoas">
          <input type="number" min={1} value={f.people} onChange={(e) => setF({ ...f, people: +e.target.value })} />
        </Field>
        <Field label="Data e hora">
          <input type="datetime-local" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
        </Field>
        <Field label="Mesa (opcional)">
          <select value={f.tableId ?? ''} onChange={(e) => setF({ ...f, tableId: e.target.value ? +e.target.value : null })}>
            <option value="">A definir</option>
            {tables?.tables
              .filter((t) => !t.mergedIntoId)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  Mesa {t.number} ({t.seats} lugares)
                </option>
              ))}
          </select>
        </Field>
        <div className="col-span-2">
          <Field label="Observações">
            <input
              value={f.notes}
              onChange={(e) => setF({ ...f, notes: e.target.value })}
              placeholder="Ex.: aniversário, cadeirinha de bebê"
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

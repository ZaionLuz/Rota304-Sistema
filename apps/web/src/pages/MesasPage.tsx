import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { can, TABLE_STATUS, TABLE_STATUS_LABEL } from '@rota/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useTables, useWaiters } from '../lib/queries';
import { elapsed, hhmm, useNow } from '../lib/time';
import { toast } from '../lib/toast';
import type { TableInfo } from '../lib/types';
import { Field, Modal, Money, PageHeader, Spinner, Tabs } from '../components/ui';

const SIZE = { round: [104, 104], square: [104, 104], rect: [168, 104] } as const;

export default function MesasPage() {
  const { data, isLoading } = useTables();
  const role = useAuth((s) => s.user?.role);
  const [area, setArea] = useState<number | 'all'>('all');
  const [view, setView] = useState<'mapa' | 'lista'>(window.innerWidth < 768 ? 'lista' : 'mapa');
  const [edit, setEdit] = useState(false);
  const [selected, setSelected] = useState<TableInfo | null>(null);
  const [tableForm, setTableForm] = useState<Partial<TableInfo> | null>(null);
  const now = useNow(30000);

  const tables = useMemo(() => (data?.tables ?? []).filter((t) => area === 'all' || t.areaId === area), [data, area]);
  if (isLoading || !data) return <Spinner />;
  const counts = Object.fromEntries(TABLE_STATUS.map((s) => [s, data.tables.filter((t) => !t.mergedIntoId && t.status === s).length]));
  const currentArea = area === 'all' ? data.areas[0]?.id : area;

  return (
    <>
      <PageHeader kicker="Salão em tempo real" title="Mapa de mesas">
        <Tabs
          value={view}
          onChange={setView}
          items={[
            { value: 'mapa', label: '🗺 Mapa' },
            { value: 'lista', label: '☰ Lista' },
          ]}
        />
        {can(role, 'mesas.editarLayout') && view === 'mapa' && (
          <button className={edit ? 'btn-primary' : 'btn-ghost'} onClick={() => setEdit(!edit)}>
            {edit ? '✔ Concluir edição' : '✎ Editar layout'}
          </button>
        )}
        {edit && (
          <button
            className="btn-ghost"
            onClick={() =>
              setTableForm({
                areaId: currentArea,
                shape: 'square',
                seats: 4,
                x: 20,
                y: 20,
                number: Math.max(0, ...data.tables.map((t) => t.number)) + 1,
              })
            }
          >
            + Mesa
          </button>
        )}
      </PageHeader>

      <div className="mb-3 flex flex-wrap gap-2" aria-label="Legenda">
        {TABLE_STATUS.map((s) => (
          <span key={s} className="chip border border-border bg-surface">
            <span className={`h-3 w-3 rounded-full bg-status-${s}`} />
            {TABLE_STATUS_LABEL[s]} <b className="num">{counts[s]}</b>
          </span>
        ))}
      </div>

      <div className="mb-4">
        <Tabs
          value={area}
          onChange={setArea}
          items={[{ value: 'all' as const, label: 'Todos' }, ...data.areas.map((a) => ({ value: a.id, label: a.name }))]}
        />
      </div>

      {view === 'lista' ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {tables
            .filter((t) => !t.mergedIntoId)
            .map((t) => (
              <TableCard key={t.id} t={t} now={now} onClick={() => setSelected(t)} />
            ))}
        </div>
      ) : (
        <FloorPlan
          tables={tables}
          areas={data.areas}
          grouped={area === 'all'}
          edit={edit}
          now={now}
          onSelect={(t) => (edit ? setTableForm(t) : setSelected(t.mergedIntoId ? data.tables.find((x) => x.id === t.mergedIntoId)! : t))}
        />
      )}

      {selected && (
        <TableActions t={data.tables.find((x) => x.id === selected.id) ?? selected} all={data.tables} onClose={() => setSelected(null)} />
      )}
      {tableForm && <TableForm t={tableForm} areas={data.areas} onClose={() => setTableForm(null)} />}
    </>
  );
}

function TableCard({
  t,
  now,
  onClick,
  style,
  small,
}: {
  t: TableInfo;
  now: number;
  onClick: () => void;
  style?: React.CSSProperties;
  small?: boolean;
}) {
  const label = `Mesa ${t.number}, ${TABLE_STATUS_LABEL[t.status]}`;
  const shape = t.shape === 'round' ? 'rounded-full' : 'rounded-lg';
  return (
    <button
      onClick={onClick}
      aria-label={label}
      style={style}
      className={`relative flex flex-col items-center justify-center border-[3px] bg-surface p-2 text-center shadow-card transition hover:-translate-y-0.5 border-status-${t.status} ${small ? shape : 'min-h-[120px] rounded-lg'} ${t.status === 'PRONTO' || t.status === 'CONTA' ? 'animate-pulse' : ''}`}
    >
      <span className={`absolute left-0 top-0 h-full w-full opacity-15 ${small ? shape : 'rounded'} bg-status-${t.status}`} />
      <span className="relative font-display text-3xl leading-none">{t.number}</span>
      {t.mergedWith.length > 0 && <span className="relative text-[10px] text-muted">+{t.mergedWith.join(', ')}</span>}
      {t.mergedIntoNumber && <span className="relative text-[10px] text-muted">junta c/ {t.mergedIntoNumber}</span>}
      {t.order ? (
        <span className="relative flex flex-col text-[11px] leading-tight">
          <Money v={t.order.partial} className="font-bold" />
          <span className="num">
            👥{t.order.people} · ⏱{elapsed(t.order.openedAt, now)}
          </span>
          <span className="truncate text-muted">{t.order.waiter.name}</span>
        </span>
      ) : t.reservation ? (
        <span className={`relative text-[11px] ${t.reservation.late ? 'font-bold text-danger' : 'text-muted'}`}>
          📅 {hhmm(t.reservation.date)} {t.reservation.late && 'atrasada'}
        </span>
      ) : (
        <span className="relative text-[11px] text-muted">{t.seats} lugares</span>
      )}
    </button>
  );
}

function FloorPlan({
  tables,
  areas,
  grouped,
  edit,
  now,
  onSelect,
}: {
  tables: TableInfo[];
  areas: { id: number; name: string }[];
  grouped: boolean;
  edit: boolean;
  now: number;
  onSelect: (t: TableInfo) => void;
}) {
  const qc = useQueryClient();
  const [pos, setPos] = useState<Record<number, { x: number; y: number }>>({});
  const drag = useRef<{ id: number; dx: number; dy: number; moved: boolean } | null>(null);
  const save = useMutation({
    mutationFn: () =>
      api.put(
        '/tables/layout',
        Object.entries(pos).map(([id, p]) => ({ id: +id, ...p })),
      ),
    onSuccess: () => {
      toast('Layout salvo ✔', 'success');
      setPos({});
      qc.invalidateQueries({ queryKey: ['tables'] });
    },
  });
  const sections = grouped ? areas : areas.filter((a) => tables.some((t) => t.areaId === a.id));
  return (
    <div className="flex flex-col gap-5">
      {edit && Object.keys(pos).length > 0 && (
        <div className="card flex items-center gap-3 p-3">
          Posições alteradas: {Object.keys(pos).length}
          <button className="btn-primary ml-auto" onClick={() => save.mutate()}>
            Salvar layout
          </button>
          <button className="btn-ghost" onClick={() => setPos({})}>
            Desfazer
          </button>
        </div>
      )}
      {sections.map((a) => {
        const ts = tables.filter((t) => t.areaId === a.id);
        const h = Math.max(260, ...ts.map((t) => (pos[t.id]?.y ?? t.y) + 140));
        return (
          <section key={a.id}>
            <h2 className="kicker mb-2">{a.name}</h2>
            <div
              className={`relative overflow-auto rounded-lg border border-border bg-surface/40 ${edit ? 'bg-[radial-gradient(rgb(var(--c-border))_1px,transparent_1px)] [background-size:20px_20px]' : ''}`}
              style={{ height: h }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d) return;
                const r = e.currentTarget.getBoundingClientRect();
                const x = Math.max(0, Math.round((e.clientX - r.left - d.dx + e.currentTarget.scrollLeft) / 10) * 10);
                const y = Math.max(0, Math.round((e.clientY - r.top - d.dy + e.currentTarget.scrollTop) / 10) * 10);
                d.moved = true;
                setPos((p) => ({ ...p, [d.id]: { x, y } }));
              }}
              onPointerUp={() => setTimeout(() => (drag.current = null))}
            >
              {ts.map((t) => {
                const [w, hh] = SIZE[t.shape];
                const p = pos[t.id] ?? t;
                return (
                  <div
                    key={t.id}
                    style={{
                      position: 'absolute',
                      left: p.x,
                      top: p.y,
                      width: w,
                      height: hh,
                      touchAction: edit ? 'none' : 'auto',
                      cursor: edit ? 'grab' : 'pointer',
                    }}
                    onPointerDown={(e) => {
                      if (!edit) return;
                      const r = e.currentTarget.getBoundingClientRect();
                      drag.current = { id: t.id, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false };
                    }}
                  >
                    <TableCard
                      t={t}
                      now={now}
                      small
                      style={{ width: '100%', height: '100%' }}
                      onClick={() => {
                        if (!drag.current?.moved) onSelect(t);
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function TableActions({ t, all, onClose }: { t: TableInfo; all: TableInfo[]; onClose: () => void }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: waiters = [] } = useWaiters();
  const [people, setPeople] = useState(t.reservation?.people ?? 2);
  const [mode, setMode] = useState<'menu' | 'merge' | 'move' | 'waiter'>('menu');
  const [mergeIds, setMergeIds] = useState<number[]>([]);
  const done = (msg: string) => {
    toast(msg, 'success');
    qc.invalidateQueries({ queryKey: ['tables'] });
    onClose();
  };
  const run = useMutation({ mutationFn: (f: () => Promise<unknown>) => f() });
  const free = all.filter((x) => x.id !== t.id && !x.order && !x.mergedIntoId && (x.status === 'LIVRE' || x.status === 'RESERVADA'));

  const open = () =>
    run.mutate(async () => {
      const o = await api.post<{ id: number }>('/orders', { type: 'MESA', tableId: t.id, people });
      onClose();
      nav(`/comandas/${o.id}`);
    });

  return (
    <Modal
      open
      onClose={onClose}
      title={`Mesa ${t.number}${t.mergedWith.length ? ` + ${t.mergedWith.join(', ')}` : ''} · ${TABLE_STATUS_LABEL[t.status]}`}
    >
      {mode === 'menu' && !t.order && (
        <div className="flex flex-col gap-4">
          {t.reservation && (
            <p className="card p-3 text-sm">
              📅 Reservada para <b>{t.reservation.name}</b> às {hhmm(t.reservation.date)} ({t.reservation.people} pessoas)
            </p>
          )}
          <Field label="Quantas pessoas?">
            <div className="flex items-center gap-2">
              <button className="btn-ghost !w-14 text-xl" onClick={() => setPeople(Math.max(1, people - 1))} aria-label="Menos">
                −
              </button>
              <span className="num w-12 text-center text-3xl">{people}</span>
              <button className="btn-ghost !w-14 text-xl" onClick={() => setPeople(people + 1)} aria-label="Mais">
                +
              </button>
            </div>
          </Field>
          <button className="btn-primary !min-h-[56px] text-base" disabled={run.isPending} onClick={open}>
            Abrir mesa e lançar →
          </button>
          <button className="btn-ghost" onClick={() => setMode('merge')}>
            Juntar com outras mesas
          </button>
          {t.mergedWith.length > 0 && (
            <button
              className="btn-ghost"
              onClick={() =>
                run.mutate(async () => {
                  await api.post(`/tables/${t.id}/split`);
                  done('Mesas separadas');
                })
              }
            >
              Separar mesas
            </button>
          )}
        </div>
      )}
      {mode === 'menu' && t.order && (
        <div className="flex flex-col gap-3">
          <div className="card grid grid-cols-3 gap-2 p-3 text-center text-sm">
            <div>
              <p className="text-muted">Parcial</p>
              <Money v={t.order.partial} className="text-lg text-primary" />
            </div>
            <div>
              <p className="text-muted">Pessoas</p>
              <p className="num text-lg">{t.order.people}</p>
            </div>
            <div>
              <p className="text-muted">Tempo</p>
              <p className="num text-lg">{elapsed(t.order.openedAt)}</p>
            </div>
          </div>
          <button
            className="btn-primary !min-h-[56px] text-base"
            onClick={() => {
              onClose();
              nav(`/comandas/${t.order!.id}`);
            }}
          >
            Ver comanda / lançar
          </button>
          <button
            className={t.callingBill ? 'btn-ghost' : 'btn-danger'}
            onClick={() =>
              run.mutate(async () => {
                await api.post(`/tables/${t.id}/bill-request`, { calling: !t.callingBill });
                done(t.callingBill ? 'Pedido de conta removido' : 'Caixa avisado: mesa pediu a conta');
              })
            }
          >
            {t.callingBill ? 'Desmarcar "pediu a conta"' : '🧾 Cliente pediu a conta'}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-ghost" onClick={() => setMode('move')}>
              Trocar de mesa
            </button>
            <button className="btn-ghost" onClick={() => setMode('waiter')}>
              Transferir garçom
            </button>
            <button className="btn-ghost" onClick={() => setMode('merge')}>
              Juntar mesas
            </button>
            {t.mergedWith.length > 0 && (
              <button
                className="btn-ghost"
                onClick={() =>
                  run.mutate(async () => {
                    await api.post(`/tables/${t.id}/split`);
                    done('Mesas separadas');
                  })
                }
              >
                Separar mesas
              </button>
            )}
          </div>
        </div>
      )}
      {mode === 'merge' && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            Selecione as mesas que vão se juntar à mesa {t.number}. Comandas abertas nelas serão unificadas nesta.
          </p>
          <div className="grid grid-cols-4 gap-2">
            {all
              .filter((x) => x.id !== t.id && !x.mergedIntoId && x.mergedWith.length === 0 && x.areaId === t.areaId)
              .map((x) => (
                <button
                  key={x.id}
                  aria-pressed={mergeIds.includes(x.id)}
                  onClick={() => setMergeIds((m) => (m.includes(x.id) ? m.filter((i) => i !== x.id) : [...m, x.id]))}
                  className={`${mergeIds.includes(x.id) ? 'btn-primary' : 'btn-ghost'} flex-col`}
                >
                  {x.number}
                  {x.order && <span className="text-[10px]">aberta</span>}
                </button>
              ))}
          </div>
          <button
            className="btn-primary"
            disabled={!mergeIds.length}
            onClick={() =>
              run.mutate(async () => {
                await api.post(`/tables/${t.id}/merge`, { tableIds: mergeIds });
                done('Mesas juntas ✔');
              })
            }
          >
            Juntar
          </button>
          <button className="btn-ghost" onClick={() => setMode('menu')}>
            Voltar
          </button>
        </div>
      )}
      {mode === 'move' && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">Para qual mesa livre?</p>
          <div className="grid grid-cols-4 gap-2">
            {free.map((x) => (
              <button
                key={x.id}
                className="btn-ghost"
                onClick={() =>
                  run.mutate(async () => {
                    await api.post(`/orders/${t.order!.id}/move`, { tableId: x.id });
                    done(`Comanda movida para a mesa ${x.number}`);
                  })
                }
              >
                {x.number}
              </button>
            ))}
          </div>
          <button className="btn-ghost" onClick={() => setMode('menu')}>
            Voltar
          </button>
        </div>
      )}
      {mode === 'waiter' && (
        <div className="flex flex-col gap-2">
          {waiters.map((w) => (
            <button
              key={w.id}
              disabled={w.id === t.order?.waiter.id}
              className="btn-ghost"
              onClick={() =>
                run.mutate(async () => {
                  await api.post(`/orders/${t.order!.id}/waiter`, { waiterId: w.id });
                  done(`Transferida para ${w.name}`);
                })
              }
            >
              🧑‍🍳 {w.name} {w.id === t.order?.waiter.id && '(atual)'}
            </button>
          ))}
          <button className="btn-ghost" onClick={() => setMode('menu')}>
            Voltar
          </button>
        </div>
      )}
    </Modal>
  );
}

function TableForm({ t, areas, onClose }: { t: Partial<TableInfo>; areas: { id: number; name: string }[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState(t);
  const body = { number: f.number, areaId: f.areaId, shape: f.shape, seats: f.seats, x: f.x, y: f.y };
  const ok = () => {
    qc.invalidateQueries({ queryKey: ['tables'] });
    onClose();
  };
  const save = useMutation({ mutationFn: () => (f.id ? api.put(`/tables/${f.id}`, body) : api.post('/tables', body)), onSuccess: ok });
  const del = useMutation({ mutationFn: () => api.del(`/tables/${f.id}`), onSuccess: ok });
  return (
    <Modal
      open
      onClose={onClose}
      title={f.id ? `Editar mesa ${t.number}` : 'Nova mesa'}
      footer={
        <>
          {f.id && (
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
      <div className="grid grid-cols-2 gap-3">
        <Field label="Número">
          <input type="number" value={f.number} onChange={(e) => setF({ ...f, number: +e.target.value })} />
        </Field>
        <Field label="Lugares">
          <input type="number" value={f.seats} onChange={(e) => setF({ ...f, seats: +e.target.value })} />
        </Field>
        <Field label="Setor">
          <select value={f.areaId} onChange={(e) => setF({ ...f, areaId: +e.target.value })}>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Formato">
          <select value={f.shape} onChange={(e) => setF({ ...f, shape: e.target.value as TableInfo['shape'] })}>
            <option value="round">Redonda</option>
            <option value="square">Quadrada</option>
            <option value="rect">Retangular</option>
          </select>
        </Field>
      </div>
    </Modal>
  );
}

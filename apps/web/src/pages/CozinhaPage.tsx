import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TICKET_LABEL, type ItemOption, type TicketStatus } from '@rota/shared';
import { api } from '../lib/api';
import { useMenu, useSettings } from '../lib/queries';
import { useSocketEvent } from '../lib/socket';
import { beep, unlockAudio } from '../lib/sound';
import { printTicket } from '../lib/print';
import { minutesSince, useNow } from '../lib/time';
import { Empty, Spinner, Tabs } from '../components/ui';

interface Ticket {
  id: number;
  status: TicketStatus;
  createdAt: string;
  startedAt: string | null;
  readyAt: string | null;
  label: string;
  sectorId: number;
  sector: { name: string; icon: string };
  order: { id: number; people: number; waiter: { name: string } };
  items: { id: number; name: string; qty: number; notes: string; options: ItemOption[]; status: string }[];
}
const NEXT: Partial<Record<TicketStatus, { to: TicketStatus; label: string; cls: string }>> = {
  NEW: { to: 'PREPARING', label: '▶ Iniciar preparo', cls: 'btn-primary' },
  PREPARING: { to: 'READY', label: '✔ Pronto', cls: 'btn-success' },
  READY: { to: 'DELIVERED', label: '🍽 Entregue', cls: 'btn-ghost' },
};

export default function CozinhaPage() {
  const { data: menu } = useMenu();
  const { data: settings } = useSettings();
  const qc = useQueryClient();
  const [sector, setSector] = useState<number | 0>(() => Number(localStorage.getItem('rota304.kds.setor')) || 0);
  const [showDelivered, setShowDelivered] = useState(false);
  const [flash, setFlash] = useState(false);
  const [sound, setSound] = useState(false);
  const known = useRef<Set<number> | null>(null);
  const now = useNow(1000);
  const key = ['kitchen', sector, showDelivered];
  const { data: tickets, isLoading } = useQuery({
    queryKey: key,
    refetchInterval: 30_000,
    queryFn: () => api.get<Ticket[]>(`/kitchen?${sector ? `sectorId=${sector}&` : ''}${showDelivered ? 'delivered=1' : ''}`),
  });
  useSocketEvent(
    'kitchen',
    useCallback(() => qc.invalidateQueries({ queryKey: ['kitchen'] }), [qc]),
  );

  // detecta pedidos novos → som + piscar
  useEffect(() => {
    if (!tickets) return;
    const ids = new Set(tickets.map((t) => t.id));
    if (known.current && [...ids].some((i) => !known.current!.has(i))) {
      if (sound) beep(3);
      setFlash(true);
      setTimeout(() => setFlash(false), 1500);
    }
    known.current = ids;
  }, [tickets, sound]);
  useEffect(() => {
    localStorage.setItem('rota304.kds.setor', String(sector));
    known.current = null;
  }, [sector]);

  const move = useMutation({
    mutationFn: ({ id, to }: { id: number; to: TicketStatus }) => api.patch(`/kitchen/${id}`, { status: to }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['kitchen'] }),
  });

  const delay = settings?.delayMinutes ?? 20;
  return (
    <div className={`-m-4 min-h-[calc(100dvh-57px)] p-4 transition-colors md:-m-6 md:p-6 ${flash ? 'bg-primary/25' : ''}`}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-5xl leading-none">🔥 Produção</h1>
        <Tabs
          value={sector}
          onChange={setSector}
          items={[{ value: 0, label: 'Todos' }, ...(menu?.sectors ?? []).map((s) => ({ value: s.id, label: `${s.icon} ${s.name}` }))]}
        />
        <div className="ml-auto flex flex-wrap gap-2">
          <button
            className={sound ? 'btn-primary' : 'btn-ghost'}
            onClick={() => {
              unlockAudio();
              setSound(!sound);
              if (!sound) beep(1);
            }}
          >
            {sound ? '🔔 Som ligado' : '🔕 Ligar som'}
          </button>
          <button className="btn-ghost" onClick={() => setShowDelivered(!showDelivered)}>
            {showDelivered ? 'Ocultar entregues' : 'Ver entregues'}
          </button>
          <button
            className="btn-ghost"
            onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
          >
            ⛶ Tela cheia
          </button>
        </div>
      </div>
      <p className="mb-4 text-sm text-muted">
        Alerta de atraso: {delay} min · {tickets?.filter((t) => t.status === 'NEW').length ?? 0} novo(s) ·{' '}
        {tickets?.filter((t) => t.status === 'PREPARING').length ?? 0} em preparo
      </p>

      {isLoading ? (
        <Spinner />
      ) : !tickets?.length ? (
        <Empty icon="✨" title="Nenhum pedido na fila">
          Cozinha em dia. Bora!
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {tickets.map((t) => {
            const mins = minutesSince(t.createdAt, now);
            const secs = Math.floor((now - new Date(t.createdAt).getTime()) / 1000) % 60;
            const late = (t.status === 'NEW' || t.status === 'PREPARING') && mins >= delay;
            const warn = !late && (t.status === 'NEW' || t.status === 'PREPARING') && mins >= delay * 0.7;
            const next = NEXT[t.status];
            const border = late
              ? 'border-danger'
              : t.status === 'READY'
                ? 'border-status-PRONTO'
                : t.status === 'NEW'
                  ? 'border-primary'
                  : warn
                    ? 'border-warning'
                    : 'border-border';
            return (
              <article
                key={t.id}
                aria-label={`${t.label}, ${TICKET_LABEL[t.status]}`}
                className={`card flex flex-col border-[3px] ${border} ${late ? 'animate-pulse' : ''} ${t.status === 'DELIVERED' ? 'opacity-50' : ''}`}
              >
                <header
                  className={`flex items-center justify-between rounded-t-[10px] px-4 py-2 ${late ? 'bg-danger text-brand-cream' : t.status === 'NEW' ? 'bg-primary text-on-primary' : 'bg-surface-2'}`}
                >
                  <span className="font-display text-3xl leading-none">{t.label}</span>
                  <span className="num text-2xl font-bold">
                    {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
                  </span>
                </header>
                <div className="flex items-center justify-between px-4 pt-2 text-sm text-muted">
                  <span>
                    {t.sector.icon} {t.sector.name} · 🧑‍🍳 {t.order.waiter.name}
                  </span>
                  <span className="chip bg-surface-2">{TICKET_LABEL[t.status]}</span>
                </div>
                <ul className="flex-1 space-y-2 px-4 py-3">
                  {t.items.map((i) => (
                    <li key={i.id} className={i.status === 'CANCELED' ? 'text-danger line-through' : ''}>
                      <p className="text-xl font-semibold leading-tight">
                        <span className="num text-primary">{i.qty}×</span> {i.name}
                      </p>
                      {i.options.map((o) => (
                        <p key={o.label} className="pl-8 text-base text-muted">
                          {o.label}
                        </p>
                      ))}
                      {i.notes && <p className="pl-8 text-base font-bold text-accent">⚠ {i.notes}</p>}
                      {i.status === 'CANCELED' && <p className="pl-8 text-sm">CANCELADO</p>}
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2 p-3 pt-0">
                  {next && (
                    <button
                      className={`${next.cls} !min-h-[56px] flex-1 text-base`}
                      disabled={move.isPending}
                      onClick={() => move.mutate({ id: t.id, to: next.to })}
                    >
                      {next.label}
                    </button>
                  )}
                  <button
                    className="btn-ghost !min-h-[56px] !px-3"
                    aria-label="Imprimir comanda de produção"
                    onClick={() => printTicket(t)}
                  >
                    🖨
                  </button>
                  {t.status === 'DELIVERED' && (
                    <button className="btn-ghost flex-1" onClick={() => move.mutate({ id: t.id, to: 'READY' })}>
                      ↩ Voltar p/ pronto
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

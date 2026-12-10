import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatBRL, PAYMENT_LABEL, PAYMENT_METHODS, type PaymentMethod } from '@rota/shared';
import { api } from '../lib/api';
import { useOpenOrders, useSettings, useTables } from '../lib/queries';
import { useLiveInvalidate } from '../lib/socket';
import { dateBR, hhmm } from '../lib/time';
import { printBill, printCashReport } from '../lib/print';
import { toast } from '../lib/toast';
import type { Order } from '../lib/types';
import { Empty, Field, Modal, Money, PageHeader, Spinner, Tabs } from '../components/ui';
import { MoneyInput } from '../components/MoneyInput';
import { requestManagerAuth } from '../components/ManagerAuth';
import { orderTitle } from './comandas/OrderList';

type ByMethod = Record<PaymentMethod, number>;
interface Summary {
  session: {
    id: number;
    openedAt: string;
    closedAt: string | null;
    openingAmount: number;
    notes: string | null;
    movements: { id: number; type: 'SANGRIA' | 'SUPRIMENTO'; amount: number; reason: string; createdAt: string }[];
  };
  byMethod: ByMethod;
  expected: ByMethod;
  counted: ByMethod | null;
  diff: ByMethod | null;
  suprimentos: number;
  sangrias: number;
  totalSales: number;
  orders: number;
}

export default function CaixaPage() {
  useLiveInvalidate(['cash'], [['cash']]);
  const { data, isLoading } = useQuery({ queryKey: ['cash'], queryFn: () => api.get<Summary | null>('/cash/current') });
  const [tab, setTab] = useState<'atual' | 'contas' | 'historico'>('atual');
  if (isLoading) return <Spinner />;
  return (
    <>
      <PageHeader kicker="Dinheiro no lugar certo" title="Caixa">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'atual', label: '💰 Caixa atual' },
            { value: 'contas', label: '🧾 Contas' },
            { value: 'historico', label: '📚 Histórico' },
          ]}
        />
      </PageHeader>
      {tab === 'atual' && (data ? <OpenCash s={data} /> : <OpenForm />)}
      {tab === 'contas' && <Bills />}
      {tab === 'historico' && <History />}
    </>
  );
}

function OpenForm() {
  const qc = useQueryClient();
  const [amount, setAmount] = useState(20000);
  const open = useMutation({
    mutationFn: () => api.post('/cash/open', { openingAmount: amount }),
    onSuccess: () => {
      toast('Caixa aberto. Bom turno!', 'success');
      qc.invalidateQueries({ queryKey: ['cash'] });
    },
  });
  return (
    <form
      className="card mx-auto flex max-w-sm flex-col gap-4 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        open.mutate();
      }}
    >
      <h2 className="text-2xl">Abrir caixa</h2>
      <Field label="Fundo de troco (R$)">
        <MoneyInput value={amount} onChange={setAmount} autoFocus />
      </Field>
      <button className="btn-primary" disabled={open.isPending}>
        Abrir caixa
      </button>
    </form>
  );
}

function OpenCash({ s }: { s: Summary }) {
  const [move, setMove] = useState<null | 'SANGRIA' | 'SUPRIMENTO'>(null);
  const [closing, setClosing] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-muted">
          Aberto às {hhmm(s.session.openedAt)} de {dateBR(s.session.openedAt)} · fundo <Money v={s.session.openingAmount} />
        </p>
        <div className="ml-auto flex gap-2">
          <button className="btn-ghost" onClick={() => setMove('SUPRIMENTO')}>
            ➕ Suprimento
          </button>
          <button className="btn-ghost" onClick={() => setMove('SANGRIA')}>
            ➖ Sangria
          </button>
          <button className="btn-danger" onClick={() => setClosing(true)}>
            Fechar caixa
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Vendas" v={s.totalSales} big />
        {PAYMENT_METHODS.map((m) => (
          <Stat key={m} label={PAYMENT_LABEL[m]} v={s.byMethod[m]} />
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="card p-4">
          <h2 className="mb-2 text-lg">Dinheiro na gaveta (esperado)</h2>
          <ul className="space-y-1 text-sm">
            <li className="flex justify-between">
              <span className="text-muted">Fundo de troco</span>
              <Money v={s.session.openingAmount} />
            </li>
            <li className="flex justify-between">
              <span className="text-muted">Vendas em dinheiro</span>
              <Money v={s.byMethod.DINHEIRO} />
            </li>
            <li className="flex justify-between">
              <span className="text-muted">Suprimentos</span>
              <Money v={s.suprimentos} />
            </li>
            <li className="flex justify-between">
              <span className="text-muted">Sangrias</span>
              <Money v={-s.sangrias} />
            </li>
            <li className="flex justify-between border-t border-border pt-1 font-semibold">
              <span>Esperado</span>
              <Money v={s.expected.DINHEIRO} className="text-primary" />
            </li>
          </ul>
          <p className="mt-2 text-xs text-muted">{s.orders} conta(s) fechada(s) neste caixa.</p>
        </section>
        <section className="card p-4">
          <h2 className="mb-2 text-lg">Movimentações</h2>
          {!s.session.movements.length ? (
            <p className="text-sm text-muted">Nenhuma sangria ou suprimento.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {s.session.movements.map((m) => (
                <li key={m.id} className="flex justify-between py-1.5">
                  <span>
                    {hhmm(m.createdAt)} · {m.type === 'SANGRIA' ? '➖ Sangria' : '➕ Suprimento'} — {m.reason}
                  </span>
                  <Money v={m.type === 'SANGRIA' ? -m.amount : m.amount} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {move && <MoveModal type={move} onClose={() => setMove(null)} />}
      {closing && <CloseModal s={s} onClose={() => setClosing(false)} />}
    </div>
  );
}

const Stat = ({ label, v, big }: { label: string; v: number; big?: boolean }) => (
  <div className={`card p-3 ${big ? 'border-primary' : ''}`}>
    <p className="text-xs text-muted">{label}</p>
    <Money v={v} className={big ? 'text-2xl text-primary' : 'text-lg'} />
  </div>
);

function MoveModal({ type, onClose }: { type: 'SANGRIA' | 'SUPRIMENTO'; onClose: () => void }) {
  const qc = useQueryClient();
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState('');
  const run = useMutation({
    mutationFn: () => api.post('/cash/movements', { type, amount, reason }),
    onSuccess: () => {
      toast(`${type === 'SANGRIA' ? 'Sangria' : 'Suprimento'} registrado`, 'success');
      qc.invalidateQueries({ queryKey: ['cash'] });
      onClose();
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={type === 'SANGRIA' ? 'Sangria (retirada)' : 'Suprimento (entrada)'}
      footer={
        <button className="btn-primary" form="mv" disabled={run.isPending}>
          Registrar
        </button>
      }
    >
      <form
        id="mv"
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run.mutate();
        }}
      >
        <Field label="Valor">
          <MoneyInput value={amount} onChange={setAmount} autoFocus />
        </Field>
        <Field label="Motivo">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={type === 'SANGRIA' ? 'Ex.: depósito no banco' : 'Ex.: reforço de troco'}
          />
        </Field>
      </form>
    </Modal>
  );
}

function CloseModal({ s, onClose }: { s: Summary; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: settings } = useSettings();
  const [counted, setCounted] = useState<ByMethod>({ ...s.expected, DINHEIRO: 0 });
  const [notes, setNotes] = useState('');
  const [report, setReport] = useState<Summary | null>(null);
  const run = useMutation({
    mutationFn: () => api.post<Summary>('/cash/close', { counted, notes }),
    onSuccess: (r) => {
      setReport(r);
      qc.invalidateQueries({ queryKey: ['cash'] });
    },
  });
  const r = report;
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={r ? 'Relatório de fechamento' : 'Fechar caixa — conferência'}
      footer={
        r ? (
          <button className="btn-primary" onClick={() => printCashReport(cashReportHtml(r, settings?.name ?? 'Rota 304'))}>
            🖨 Imprimir relatório
          </button>
        ) : (
          <button className="btn-danger" disabled={run.isPending} onClick={() => run.mutate()}>
            Confirmar fechamento
          </button>
        )
      }
    >
      {!r ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            Conte o dinheiro da gaveta e confira os totais das maquininhas/PIX. As diferenças aparecem no relatório.
          </p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted">
                <th>Forma</th>
                <th>Esperado</th>
                <th>Contado</th>
                <th>Diferença</th>
              </tr>
            </thead>
            <tbody>
              {PAYMENT_METHODS.map((m) => {
                const d = counted[m] - s.expected[m];
                return (
                  <tr key={m} className="border-t border-border">
                    <td className="py-2">{PAYMENT_LABEL[m]}</td>
                    <td>
                      <Money v={s.expected[m]} />
                    </td>
                    <td>
                      <MoneyInput
                        className="w-32"
                        value={counted[m]}
                        onChange={(v) => setCounted({ ...counted, [m]: v })}
                        aria-label={`Contado ${PAYMENT_LABEL[m]}`}
                      />
                    </td>
                    <td className={d === 0 ? 'text-success' : 'text-danger'}>
                      <Money v={d} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Field label="Observações">
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>
      ) : (
        <div className="flex flex-col gap-2 text-sm">
          <p>
            Caixa #{r.session.id} · {dateBR(r.session.openedAt)} {hhmm(r.session.openedAt)} –{' '}
            {r.session.closedAt && hhmm(r.session.closedAt)} · {r.orders} contas · vendas <Money v={r.totalSales} />
          </p>
          {PAYMENT_METHODS.map((m) => (
            <div key={m} className="flex justify-between border-t border-border py-1">
              <span>{PAYMENT_LABEL[m]}</span>
              <span>
                esperado <Money v={r.expected[m]} /> · contado <Money v={r.counted![m]} /> ·{' '}
                <b className={r.diff![m] === 0 ? 'text-success' : 'text-danger'}>
                  {r.diff![m] > 0 ? 'sobra' : r.diff![m] < 0 ? 'falta' : 'ok'} <Money v={Math.abs(r.diff![m])} />
                </b>
              </span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

export function cashReportHtml(r: Summary, name: string) {
  const row = (l: string, v: string) => `<div class="row"><span>${l}</span><span>${v}</span></div>`;
  return `<h1>${name.toUpperCase()}</h1><h2>FECHAMENTO DE CAIXA #${r.session.id}</h2>
    ${row('Abertura', new Date(r.session.openedAt).toLocaleString('pt-BR'))}${row('Fechamento', r.session.closedAt ? new Date(r.session.closedAt).toLocaleString('pt-BR') : '-')}<hr>
    ${row('Fundo de troco', formatBRL(r.session.openingAmount))}${row('Suprimentos', formatBRL(r.suprimentos))}${row('Sangrias', formatBRL(-r.sangrias))}
    ${row('Contas fechadas', String(r.orders))}${row('Total de vendas', formatBRL(r.totalSales))}<hr>
    ${PAYMENT_METHODS.map((m) => `<b>${PAYMENT_LABEL[m]}</b>${row('Esperado', formatBRL(r.expected[m]))}${r.counted ? row('Contado', formatBRL(r.counted[m])) + row('Diferença', formatBRL(r.diff![m])) : ''}`).join('')}
    ${r.session.notes ? `<hr><div>Obs.: ${r.session.notes}</div>` : ''}<hr><div class="c">Conferido por: ____________________</div>`;
}

/** Contas: abertas (pediu a conta primeiro) e fechadas hoje (reimprimir/reabrir) */
function Bills() {
  const { data: open = [] } = useOpenOrders();
  const { data: tables } = useTables();
  const { data: settings } = useSettings();
  const qc = useQueryClient();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  useLiveInvalidate(['orders'], [['history']]);
  const { data: closed = [] } = useQuery({ queryKey: ['history', date], queryFn: () => api.get<Order[]>(`/billing/history?date=${date}`) });
  const calling = new Set(tables?.tables.filter((t) => t.callingBill).map((t) => t.id));
  const sorted = [...open].sort((a, b) => Number(calling.has(b.tableId ?? -1)) - Number(calling.has(a.tableId ?? -1)));
  const reopen = async (o: Order) => {
    const reason = prompt('Motivo para reabrir a conta:');
    if (!reason) return;
    const auth = await requestManagerAuth(`Reabrir ${orderTitle(o)} (${formatBRL(o.total)}) — os pagamentos serão estornados`);
    if (!auth) return;
    try {
      await api.post(`/billing/${o.id}/reopen`, { reason, auth });
      toast('Conta reaberta', 'success');
      qc.invalidateQueries({ queryKey: ['history'] });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section>
        <h2 className="mb-2 text-xl">Abertas</h2>
        {!sorted.length ? (
          <Empty icon="🧾" title="Nenhuma conta aberta" />
        ) : (
          <ul className="flex flex-col gap-2">
            {sorted.map((o) => (
              <li key={o.id} className={`card flex items-center gap-3 p-3 ${calling.has(o.tableId ?? -1) ? 'border-status-CONTA' : ''}`}>
                <div className="flex-1">
                  <p className="font-head text-lg">
                    {orderTitle(o)}{' '}
                    {calling.has(o.tableId ?? -1) && <span className="chip bg-status-CONTA text-brand-cream">pediu a conta</span>}
                  </p>
                  <p className="text-xs text-muted">
                    {o.waiter.name} · {o.items.length} itens
                  </p>
                </div>
                <Money v={o.totals.total} className="text-primary" />
                <Link className="btn-primary" to={`/comandas/${o.id}/fechar`}>
                  Fechar
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <div className="mb-2 flex items-center gap-2">
          <h2 className="text-xl">Fechadas</h2>
          <input type="date" className="ml-auto" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Data" />
        </div>
        {!closed.length ? (
          <Empty icon="📭" title="Nada fechado nesta data" />
        ) : (
          <ul className="flex flex-col gap-2">
            {closed.map((o) => (
              <li key={o.id} className="card flex flex-wrap items-center gap-2 p-3">
                <div className="flex-1">
                  <p className="font-head">
                    {orderTitle(o)} <span className="text-xs text-muted">#{o.id}</span>
                  </p>
                  <p className="text-xs text-muted">
                    {o.closedAt && hhmm(o.closedAt)} ·{' '}
                    {o.status === 'CANCELED'
                      ? 'Cancelada'
                      : o.payments
                          .filter((p) => !p.refunded)
                          .map((p) => PAYMENT_LABEL[p.method as PaymentMethod])
                          .join(' + ')}
                  </p>
                </div>
                <Money v={o.total} />
                {o.status === 'CLOSED' && (
                  <>
                    <button
                      className="btn-ghost !px-2"
                      aria-label="Reimprimir"
                      onClick={() =>
                        printBill(
                          o,
                          {
                            subtotal: o.totals.subtotal,
                            discount: o.totals.discount,
                            service: o.totals.service,
                            couvert: o.totals.couvert,
                            total: o.total,
                          },
                          settings!,
                          {
                            payments: o.payments
                              .filter((p) => !p.refunded)
                              .map((p) => ({ method: p.method as PaymentMethod, amount: p.amount, change: p.change })),
                          },
                        )
                      }
                    >
                      🖨
                    </button>
                    <button className="btn-ghost text-xs" onClick={() => void reopen(o)}>
                      Reabrir 🔒
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function History() {
  const { data: settings } = useSettings();
  const { data = [] } = useQuery({
    queryKey: ['cash-sessions'],
    queryFn: () =>
      api.get<
        { id: number; openedAt: string; closedAt: string | null; openingAmount: number; openedBy: string; closedBy: string | null }[]
      >('/cash/sessions'),
  });
  const [sel, setSel] = useState<number | null>(null);
  const { data: rep } = useQuery({
    queryKey: ['cash-session', sel],
    enabled: !!sel,
    queryFn: () => api.get<Summary>(`/cash/sessions/${sel}`),
  });
  return (
    <div className="grid gap-4 md:grid-cols-[320px_1fr]">
      <ul className="card max-h-[70dvh] divide-y divide-border overflow-y-auto">
        {data.map((s) => (
          <li key={s.id}>
            <button
              className={`w-full p-3 text-left hover:bg-surface-2 ${sel === s.id ? 'bg-surface-2' : ''}`}
              onClick={() => setSel(s.id)}
            >
              <p className="font-head">
                Caixa #{s.id} · {dateBR(s.openedAt)}
              </p>
              <p className="text-xs text-muted">
                {s.openedBy} · {s.closedAt ? `fechado ${hhmm(s.closedAt)}` : 'ABERTO'}
              </p>
            </button>
          </li>
        ))}
      </ul>
      <div className="card p-4">
        {!rep ? (
          <p className="text-muted">Selecione um caixa.</p>
        ) : (
          <div className="flex flex-col gap-2 text-sm">
            <div className="flex items-center">
              <h2 className="text-xl">Caixa #{rep.session.id}</h2>
              <button className="btn-ghost ml-auto" onClick={() => printCashReport(cashReportHtml(rep, settings?.name ?? 'Rota 304'))}>
                🖨 Imprimir
              </button>
            </div>
            <p>
              Vendas <Money v={rep.totalSales} /> · {rep.orders} contas · sangrias <Money v={rep.sangrias} /> · suprimentos{' '}
              <Money v={rep.suprimentos} />
            </p>
            {PAYMENT_METHODS.map((m) => (
              <div key={m} className="flex justify-between border-t border-border py-1">
                <span>{PAYMENT_LABEL[m]}</span>
                <span>
                  esperado <Money v={rep.expected[m]} />
                  {rep.counted && (
                    <>
                      {' '}
                      · contado <Money v={rep.counted[m]} /> ·{' '}
                      <b className={rep.diff![m] === 0 ? 'text-success' : 'text-danger'}>
                        dif. <Money v={rep.diff![m]} />
                      </b>
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import {
  calcBill,
  calcChange,
  formatBRL,
  PAYMENT_LABEL,
  PAYMENT_METHODS,
  pixPayload,
  splitByItems,
  splitEqually,
  type PaymentMethod,
} from '@rota/shared';
import { api } from '../../lib/api';
import { useSettings } from '../../lib/queries';
import { printBill } from '../../lib/print';
import { toast } from '../../lib/toast';
import type { Order } from '../../lib/types';
import { Modal, Money, Spinner, Tabs } from '../../components/ui';
import { MoneyInput } from '../../components/MoneyInput';
import { requestManagerAuth } from '../../components/ManagerAuth';
import { useOrder } from './OrderDetail';
import { orderTitle } from './OrderList';

interface PayLine {
  method: PaymentMethod;
  amount: number;
  received: number;
}
const ICON: Record<PaymentMethod, string> = { DINHEIRO: '💵', PIX: '⚡', CREDITO: '💳', DEBITO: '💳', VR: '🎫' };

export default function CloseBill() {
  const id = Number(useParams().id);
  const { data: order } = useOrder(id);
  const { data: settings } = useSettings();
  const [done, setDone] = useState<Done | null>(null);
  if (done) return <DoneView d={done} />;
  if (!order || !settings) return <Spinner />;
  if (order.status !== 'OPEN')
    return (
      <div className="card p-6">
        Esta comanda não está aberta.{' '}
        <Link className="text-primary underline" to="/caixa">
          Ir para o caixa
        </Link>
      </div>
    );
  return <CloseForm order={order} key={order.id} onDone={setDone} />;
}

interface Done {
  change: number;
  total: number;
  payments: PayLine[];
  order: Order;
  totals: ReturnType<typeof calcBill>;
}
function DoneView({ d }: { d: Done }) {
  const nav = useNavigate();
  const { data: settings } = useSettings();
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-10 text-center">
      <p className="text-6xl">✅</p>
      <h1 className="font-display text-5xl">Conta fechada!</h1>
      <p className="text-muted">
        {orderTitle(d.order)} · total <Money v={d.total} />
      </p>
      {d.change > 0 && (
        <div className="card w-full p-6">
          <p className="kicker">Troco</p>
          <Money v={d.change} className="font-display text-6xl text-primary" />
        </div>
      )}
      <button
        className="btn-ghost w-full"
        onClick={() =>
          printBill(d.order, d.totals, settings!, {
            payments: d.payments.map((p) => ({ ...p, change: p.method === 'DINHEIRO' ? calcChange(p.amount, p.received) : 0 })),
          })
        }
      >
        🖨 Imprimir conta
      </button>
      <button className="btn-primary w-full" autoFocus onClick={() => nav('/mesas')}>
        Voltar ao mapa
      </button>
    </div>
  );
}

function CloseForm({ order, onDone }: { order: Order; onDone: (d: Done) => void }) {
  const { data: settings } = useSettings();
  const qc = useQueryClient();
  const [serviceOn, setServiceOn] = useState(order.serviceRate > 0 || order.type === 'MESA');
  const [servicePct, setServicePct] = useState((order.serviceRate || settings!.serviceRate) / 100);
  const [discType, setDiscType] = useState<'VALUE' | 'PERCENT'>('VALUE');
  const [discValue, setDiscValue] = useState(0);
  const [couvertOn, setCouvertOn] = useState(order.couvert > 0);
  const [couvert, setCouvert] = useState(order.couvert || settings!.couvert);
  const [splitMode, setSplitMode] = useState<'unica' | 'igual' | 'itens'>('unica');
  const [parts, setParts] = useState(order.people);
  const [assign, setAssign] = useState<Record<number, number[]>>({});
  const [lines, setLines] = useState<PayLine[]>([]);
  const [pix, setPix] = useState<number | null>(null);

  const items = order.items.filter((i) => i.status !== 'CANCELED');
  const discountValue = discType === 'PERCENT' ? Math.round(discValue * 100) : discValue;
  const bill = {
    items: items.map((i) => ({ id: i.id, unitPrice: i.unitPrice, qty: i.qty })),
    serviceRate: serviceOn ? Math.round(servicePct * 100) : 0,
    discountType: discValue ? discType : null,
    discountValue,
    couvert: couvertOn ? couvert : 0,
    people: order.people,
  };
  const totals = calcBill(bill);
  const prepaid = order.payments.filter((p) => !p.refunded).reduce((s, p) => s + p.amount, 0);
  const due = totals.total - prepaid;
  const paid = lines.reduce((s, l) => s + l.amount, 0);
  const remaining = due - paid;
  const change = lines.reduce((s, l) => s + (l.method === 'DINHEIRO' ? calcChange(l.amount, l.received) : 0), 0);

  const split = useMemo(() => {
    try {
      if (splitMode === 'igual') return splitEqually(totals.total, Math.max(1, parts));
      if (splitMode === 'itens') return splitByItems(bill, Math.max(1, parts), assign);
    } catch {
      return null;
    }
    return null;
  }, [splitMode, parts, assign, totals.total]); // eslint-disable-line react-hooks/exhaustive-deps

  const addLine = (method: PaymentMethod, amount = remaining) => {
    if (amount > 0) setLines([...lines, { method, amount, received: amount }]);
  };

  const close = useMutation({
    mutationFn: async () => {
      const auth =
        totals.discount > 0 ? await requestManagerAuth(`Desconto de ${formatBRL(totals.discount)} em ${orderTitle(order)}`) : undefined;
      if (totals.discount > 0 && !auth) throw new Error('Desconto precisa de autorização');
      return api.post<{ change: number; totals: { total: number } }>(`/billing/${order.id}/close`, {
        serviceRate: bill.serviceRate,
        discountType: bill.discountType,
        discountValue,
        couvert: bill.couvert,
        payments: lines.map((l) => ({ method: l.method, amount: l.amount, received: l.method === 'DINHEIRO' ? l.received : undefined })),
        auth,
      });
    },
    onSuccess: (r) => {
      onDone({ change: r.change, total: r.totals.total, payments: lines, order, totals });
      qc.invalidateQueries({ queryKey: ['tables'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link to={`/comandas/${order.id}`} className="btn-ghost !px-3" aria-label="Voltar">
          ←
        </Link>
        <div>
          <p className="kicker">Fechamento de conta</p>
          <h1 className="font-display text-4xl leading-none">{orderTitle(order)}</h1>
        </div>
        <button
          className="btn-ghost ml-auto"
          onClick={() => printBill(order, totals, settings!, { split: split ?? undefined, preview: true })}
        >
          🖨 Pré-conta
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_420px]">
        <div className="flex flex-col gap-4">
          <section className="card p-4">
            <h2 className="mb-3 text-lg">Itens</h2>
            <ul className="divide-y divide-border text-sm">
              {items.map((i) => (
                <li key={i.id} className="flex justify-between py-1.5">
                  <span>
                    {i.qty}× {i.name}{' '}
                    {i.options.length > 0 && <span className="text-muted">({i.options.map((o) => o.label).join(', ')})</span>}
                  </span>
                  <Money v={i.qty * i.unitPrice} />
                </li>
              ))}
            </ul>
          </section>

          <section className="card grid gap-4 p-4 sm:grid-cols-3">
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-text">
                <input type="checkbox" checked={serviceOn} onChange={(e) => setServiceOn(e.target.checked)} /> Taxa de serviço
              </label>
              {serviceOn && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={30}
                    className="w-20"
                    value={servicePct}
                    onChange={(e) => setServicePct(+e.target.value)}
                    aria-label="Percentual da taxa"
                  />
                  %
                </div>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm text-muted">Desconto 🔒</span>
              <div className="flex gap-1">
                <select
                  className="w-20"
                  value={discType}
                  onChange={(e) => {
                    setDiscType(e.target.value as 'VALUE');
                    setDiscValue(0);
                  }}
                  aria-label="Tipo de desconto"
                >
                  <option value="VALUE">R$</option>
                  <option value="PERCENT">%</option>
                </select>
                {discType === 'VALUE' ? (
                  <MoneyInput className="w-full" value={discValue} onChange={setDiscValue} aria-label="Valor do desconto" />
                ) : (
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className="w-full"
                    value={discValue}
                    onChange={(e) => setDiscValue(+e.target.value)}
                    aria-label="Percentual de desconto"
                  />
                )}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-text">
                <input type="checkbox" checked={couvertOn} onChange={(e) => setCouvertOn(e.target.checked)} /> Couvert (por pessoa)
              </label>
              {couvertOn && <MoneyInput value={couvert} onChange={setCouvert} aria-label="Couvert por pessoa" />}
            </div>
          </section>

          <section className="card p-4">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <h2 className="text-lg">Dividir conta</h2>
              <Tabs
                value={splitMode}
                onChange={setSplitMode}
                items={[
                  { value: 'unica', label: 'Não dividir' },
                  { value: 'igual', label: 'Igualmente' },
                  { value: 'itens', label: 'Por itens' },
                ]}
              />
              {splitMode !== 'unica' && (
                <label className="flex items-center gap-2">
                  Pessoas{' '}
                  <input
                    type="number"
                    min={1}
                    max={30}
                    className="w-20"
                    value={parts}
                    onChange={(e) => setParts(Math.max(1, +e.target.value))}
                  />
                </label>
              )}
            </div>
            {splitMode === 'itens' && (
              <div className="mb-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      <th className="text-left">Item</th>
                      {Array.from({ length: parts }, (_, p) => (
                        <th key={p} className="px-1">
                          P{p + 1}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i) => (
                      <tr key={i.id} className="border-t border-border">
                        <td className="py-1">
                          {i.qty}× {i.name}
                        </td>
                        {Array.from({ length: parts }, (_, p) => (
                          <td key={p} className="text-center">
                            <input
                              type="checkbox"
                              aria-label={`${i.name} para pessoa ${p + 1}`}
                              checked={assign[i.id]?.includes(p) ?? false}
                              onChange={(e) =>
                                setAssign({
                                  ...assign,
                                  [i.id]: e.target.checked ? [...(assign[i.id] ?? []), p] : (assign[i.id] ?? []).filter((x) => x !== p),
                                })
                              }
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!split && (
                  <p className="mt-2 text-sm text-warning">
                    Marque quem consumiu cada item (itens compartilhados podem ter várias pessoas).
                  </p>
                )}
              </div>
            )}
            {split && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {split.map((v, i) => (
                  <div key={i} className="rounded border border-border p-2 text-center">
                    <p className="text-xs text-muted">Pessoa {i + 1}</p>
                    <Money v={v} className="text-lg" />
                    <div className="mt-1 flex justify-center gap-1">
                      {(['DINHEIRO', 'PIX', 'CREDITO', 'DEBITO'] as const).map((m) => (
                        <button
                          key={m}
                          title={PAYMENT_LABEL[m]}
                          aria-label={`Pessoa ${i + 1} paga em ${PAYMENT_LABEL[m]}`}
                          className="btn-ghost !min-h-[36px] !px-2"
                          onClick={() => addLine(m, Math.min(v, remaining))}
                        >
                          {ICON[m]}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="card flex flex-col gap-3 p-4 lg:sticky lg:top-20 lg:self-start">
          <div className="space-y-1 text-sm">
            <Row l="Subtotal" v={totals.subtotal} />
            {totals.discount > 0 && <Row l="Desconto" v={-totals.discount} />}
            {totals.service > 0 && <Row l={`Serviço (${servicePct}%)`} v={totals.service} />}
            {totals.couvert > 0 && <Row l="Couvert" v={totals.couvert} />}
            {prepaid > 0 && <Row l="Já pago (parcial)" v={-prepaid} />}
          </div>
          <div className="flex items-baseline justify-between border-y border-border py-2">
            <span className="font-head text-xl">A pagar</span>
            <Money v={due} className="font-display text-4xl text-primary" />
          </div>

          <div className="grid grid-cols-3 gap-2">
            {PAYMENT_METHODS.map((m) => (
              <button key={m} className="btn-ghost flex-col !gap-0 !py-1 text-xs" disabled={remaining <= 0} onClick={() => addLine(m)}>
                <span className="text-lg">{ICON[m]}</span>
                {PAYMENT_LABEL[m]}
              </button>
            ))}
          </div>
          {lines.map((l, idx) => (
            <div key={idx} className="rounded border border-border p-2">
              <div className="flex items-center gap-2">
                <span className="w-28 text-sm">
                  {ICON[l.method]} {PAYMENT_LABEL[l.method]}
                </span>
                <MoneyInput
                  className="w-full"
                  value={l.amount}
                  aria-label={`Valor ${PAYMENT_LABEL[l.method]}`}
                  onChange={(v) => setLines(lines.map((x, k) => (k === idx ? { ...x, amount: v, received: Math.max(v, x.received) } : x)))}
                />
                <button
                  className="btn-ghost !px-2"
                  aria-label="Remover pagamento"
                  onClick={() => setLines(lines.filter((_, k) => k !== idx))}
                >
                  ✕
                </button>
              </div>
              {l.method === 'DINHEIRO' && (
                <div className="mt-2 flex items-center gap-2 text-sm">
                  <span className="w-28 text-muted">Recebido</span>
                  <MoneyInput
                    className="w-full"
                    value={l.received}
                    aria-label="Valor recebido em dinheiro"
                    onChange={(v) => setLines(lines.map((x, k) => (k === idx ? { ...x, received: v } : x)))}
                  />
                </div>
              )}
              {l.method === 'DINHEIRO' && (
                <div className="mt-1 flex gap-1">
                  {[2000, 5000, 10000, 20000].map((n) => (
                    <button
                      key={n}
                      className="chip border border-border bg-surface-2 !py-1.5"
                      onClick={() => setLines(lines.map((x, k) => (k === idx ? { ...x, received: n } : x)))}
                    >
                      {formatBRL(n)}
                    </button>
                  ))}
                </div>
              )}
              {l.method === 'PIX' && (
                <button className="btn-ghost mt-2 w-full" onClick={() => setPix(l.amount)}>
                  Mostrar QR Code PIX
                </button>
              )}
            </div>
          ))}
          <div className="space-y-1 text-sm">
            <Row l="Pago" v={paid} />
            <div
              className={`flex justify-between font-semibold ${remaining > 0 ? 'text-warning' : remaining < 0 ? 'text-danger' : 'text-success'}`}
            >
              <span>{remaining >= 0 ? 'Falta' : 'Excedente (só dinheiro dá troco)'}</span>
              <Money v={Math.abs(remaining)} />
            </div>
            {change > 0 && (
              <div className="flex items-baseline justify-between">
                <span className="font-head text-lg">Troco</span>
                <Money v={change} className="text-2xl text-primary" />
              </div>
            )}
          </div>
          <button
            className="btn-primary !min-h-[56px] text-base"
            disabled={remaining !== 0 || !lines.length || close.isPending}
            onClick={() => close.mutate()}
          >
            {close.isPending ? 'Fechando…' : '✔ Confirmar e fechar conta'}
          </button>
          <PartialPayment
            order={order}
            remaining={remaining}
            lines={lines}
            onDone={() => {
              setLines([]);
              toast('Pagamento parcial registrado', 'success');
            }}
          />
        </aside>
      </div>
      {pix !== null && (
        <Modal open onClose={() => setPix(null)} title={`PIX · ${formatBRL(pix)}`}>
          {settings!.pixKey ? (
            <div className="flex flex-col items-center gap-3">
              <div className="rounded bg-brand-cream p-3">
                <QRCodeSVG
                  value={pixPayload({
                    key: settings!.pixKey,
                    name: settings!.name,
                    city: settings!.city,
                    amountCents: pix,
                    txid: `ROTA${order.id}`,
                  })}
                  size={240}
                />
              </div>
              <p className="text-sm text-muted">Chave: {settings!.pixKey}</p>
              <button
                className="btn-ghost"
                onClick={() =>
                  navigator.clipboard?.writeText(
                    pixPayload({
                      key: settings!.pixKey,
                      name: settings!.name,
                      city: settings!.city,
                      amountCents: pix,
                      txid: `ROTA${order.id}`,
                    }),
                  )
                }
              >
                Copiar "copia e cola"
              </button>
            </div>
          ) : (
            <p>Cadastre a chave PIX em Admin → Configurações.</p>
          )}
        </Modal>
      )}
    </div>
  );
}

const Row = ({ l, v }: { l: string; v: number }) => (
  <div className="flex justify-between">
    <span className="text-muted">{l}</span>
    <Money v={v} />
  </div>
);

/** Registra as linhas como pagamento parcial sem fechar (pessoa que vai embora antes) */
function PartialPayment({ order, remaining, lines, onDone }: { order: Order; remaining: number; lines: PayLine[]; onDone: () => void }) {
  const qc = useQueryClient();
  const run = useMutation({
    mutationFn: async () => {
      for (const l of lines) await api.post(`/billing/${order.id}/payments`, { method: l.method, amount: l.amount, received: l.received });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['order', String(order.id)] });
      onDone();
    },
  });
  if (!lines.length || remaining <= 0) return null;
  return (
    <button className="btn-ghost text-xs" disabled={run.isPending} onClick={() => run.mutate()}>
      Registrar como pagamento parcial (conta continua aberta)
    </button>
  );
}

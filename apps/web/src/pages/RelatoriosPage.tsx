import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatBRL } from '@rota/shared';
import { api } from '../lib/api';
import { useTokenColors } from '../lib/colors';
import { Money, PageHeader, Spinner, Tabs } from '../components/ui';

interface Report {
  kpis: Record<
    | 'revenue'
    | 'orders'
    | 'avgTicket'
    | 'people'
    | 'avgPerPerson'
    | 'service'
    | 'discounts'
    | 'canceledValue'
    | 'canceledCount'
    | 'avgPrep'
    | 'turnover'
    | 'avgOccupancy',
    number
  >;
  series: { label: string; revenue: number; orders: number }[];
  topProducts: { name: string; qty: number; revenue: number }[];
  byCategory: { name: string; qty: number; revenue: number }[];
  byWaiter: { name: string; orders: number; revenue: number }[];
  byPayment: { method: string; count: number; revenue: number }[];
  peakHours: { hour: string; orders: number; revenue: number }[];
  prepTime: { sector: string; minutes: number }[];
  events: { date: string; action: string; user: string | null; authorizedBy: string | null; details: string; orderId: number | null }[];
}
const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const ACTION: Record<string, string> = {
  cancelar_item: 'Item cancelado',
  cancelar_comanda: 'Comanda cancelada',
  desconto: 'Desconto',
  reabrir_conta: 'Conta reaberta',
  estornar_pagamento: 'Estorno',
};
const PRESETS = { hoje: 0, '7d': 6, '30d': 29, '90d': 89 } as const;

export default function RelatoriosPage() {
  const [preset, setPreset] = useState<keyof typeof PRESETS | 'custom'>('30d');
  const [from, setFrom] = useState(iso(new Date(Date.now() - 29 * 86400e3)));
  const [to, setTo] = useState(iso(new Date()));
  const [group, setGroup] = useState<'day' | 'week' | 'month'>('day');
  const qs = `from=${from}&to=${to}&group=${group}`;
  const { data, isLoading } = useQuery({ queryKey: ['report', qs], queryFn: () => api.get<Report>(`/reports?${qs}`) });
  const c = useTokenColors();
  const pick = (p: keyof typeof PRESETS) => {
    setPreset(p);
    setFrom(iso(new Date(Date.now() - PRESETS[p] * 86400e3)));
    setTo(iso(new Date()));
  };
  const axis = { stroke: c.muted, fontSize: 12, tickLine: false };
  const tip = {
    contentStyle: { background: c.surface, border: `1px solid ${c.border}`, borderRadius: 8, color: c.text },
    cursor: { fill: c.border, opacity: 0.4 },
  };
  const money = (v: number) => formatBRL(v);
  const short = (v: number) => `R$${Math.round(v / 100000)}k`;

  return (
    <>
      <PageHeader kicker="Como anda a parada" title="Relatórios">
        <button className="btn-ghost" onClick={() => api.download(`/reports/export.csv?${qs}`, `relatorio-${from}-${to}.csv`)}>
          ⬇ CSV
        </button>
        <button className="btn-ghost" onClick={() => api.download(`/reports/export.pdf?${qs}`, `relatorio-${from}-${to}.pdf`)}>
          ⬇ PDF
        </button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Tabs
          value={preset}
          onChange={(p) => p !== 'custom' && pick(p)}
          items={[
            { value: 'hoje', label: 'Hoje' },
            { value: '7d', label: '7 dias' },
            { value: '30d', label: '30 dias' },
            { value: '90d', label: '90 dias' },
            { value: 'custom', label: 'Período' },
          ]}
        />
        <input
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            setPreset('custom');
          }}
          aria-label="De"
        />
        <input
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            setPreset('custom');
          }}
          aria-label="Até"
        />
        <Tabs
          value={group}
          onChange={setGroup}
          items={[
            { value: 'day', label: 'Dia' },
            { value: 'week', label: 'Semana' },
            { value: 'month', label: 'Mês' },
          ]}
        />
      </div>
      {isLoading || !data ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
            <Kpi label="Faturamento" big>
              <Money v={data.kpis.revenue} />
            </Kpi>
            <Kpi label="Contas fechadas">{data.kpis.orders}</Kpi>
            <Kpi label="Ticket médio">
              <Money v={data.kpis.avgTicket} />
            </Kpi>
            <Kpi label="Por pessoa">
              <Money v={data.kpis.avgPerPerson} />
            </Kpi>
            <Kpi label="Preparo médio">{data.kpis.avgPrep} min</Kpi>
            <Kpi label="Giro de mesas">{data.kpis.turnover}/dia</Kpi>
            <Kpi label="Permanência média">{data.kpis.avgOccupancy} min</Kpi>
            <Kpi label="Taxa de serviço">
              <Money v={data.kpis.service} />
            </Kpi>
            <Kpi label="Descontos">
              <Money v={data.kpis.discounts} />
            </Kpi>
            <Kpi label="Cancelamentos">
              {data.kpis.canceledCount} · <Money v={data.kpis.canceledValue} />
            </Kpi>
          </div>

          <Card title="Faturamento por período">
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={data.series} margin={{ left: 8, right: 16, top: 8 }}>
                <CartesianGrid stroke={c.border} vertical={false} />
                <XAxis dataKey="label" {...axis} tickFormatter={(l: string) => l.split('-').reverse().slice(0, 2).join('/')} />
                <YAxis {...axis} tickFormatter={short} width={56} />
                <Tooltip {...tip} formatter={(v) => [money(Number(v)), 'Faturamento']} />
                <Line
                  type="monotone"
                  dataKey="revenue"
                  stroke={c.primary}
                  strokeWidth={2}
                  dot={{ r: 3, fill: c.primary }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <HBar title="Produtos mais vendidos (faturamento)" data={data.topProducts.slice(0, 10)} k="name" c={c} tip={tip} />
            <HBar title="Vendas por categoria" data={data.byCategory} k="name" c={c} tip={tip} />
            <HBar title="Vendas por garçom" data={data.byWaiter} k="name" c={c} tip={tip} />
            <HBar title="Por forma de pagamento" data={data.byPayment} k="method" c={c} tip={tip} />
            <Card title="Horários de pico (contas abertas por hora)">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={data.peakHours} barCategoryGap={2}>
                  <CartesianGrid stroke={c.border} vertical={false} />
                  <XAxis dataKey="hour" {...axis} />
                  <YAxis {...axis} width={32} allowDecimals={false} />
                  <Tooltip {...tip} formatter={(v) => [v, 'Contas']} />
                  <Bar dataKey="orders" fill={c.primary} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </Card>
            <Card title="Tempo médio de preparo por setor">
              <ul className="flex flex-col gap-3 pt-2">
                {data.prepTime.map((p) => (
                  <li key={p.sector}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span>{p.sector}</span>
                      <span className="num">{p.minutes} min</span>
                    </div>
                    <div className="h-2 rounded-full bg-surface-2">
                      <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, (p.minutes / 45) * 100)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <Card title="Cancelamentos, descontos e estornos">
            <div className="max-h-80 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted">
                  <tr>
                    <th>Data</th>
                    <th>Ação</th>
                    <th>Comanda</th>
                    <th>Usuário</th>
                    <th>Autorizado por</th>
                    <th>Detalhes</th>
                  </tr>
                </thead>
                <tbody>
                  {data.events.map((e, i) => (
                    <tr key={i} className="border-t border-border">
                      <td className="py-1.5">{new Date(e.date).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                      <td>{ACTION[e.action] ?? e.action}</td>
                      <td>#{e.orderId}</td>
                      <td>{e.user ?? '—'}</td>
                      <td>{e.authorizedBy ?? '—'}</td>
                      <td className="text-muted">
                        {Object.entries(JSON.parse(e.details))
                          .map(([k, v]) => `${k}: ${typeof v === 'number' && /valor|total/.test(k) ? formatBRL(v) : v}`)
                          .join(' · ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}

const Kpi = ({ label, children, big }: { label: string; children: ReactNode; big?: boolean }) => (
  <div className={`card p-3 ${big ? 'border-primary' : ''}`}>
    <p className="text-xs text-muted">{label}</p>
    <p className={`num break-words ${big ? 'text-xl text-primary' : 'text-lg'}`}>{children}</p>
  </div>
);
const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="card p-4">
    <h2 className="mb-2 text-lg">{title}</h2>
    {children}
  </section>
);

function HBar<T extends { revenue: number }>({
  title,
  data,
  k,
  c,
  tip,
}: {
  title: string;
  data: T[];
  k: string;
  c: ReturnType<typeof useTokenColors>;
  tip: object;
}) {
  return (
    <Card title={title}>
      <ResponsiveContainer width="100%" height={Math.max(160, data.length * 30)}>
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 72 }} barCategoryGap={2}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey={k as string} width={150} stroke={c.muted} fontSize={12} tickLine={false} axisLine={false} />
          <Tooltip {...tip} formatter={(v) => [formatBRL(Number(v)), 'Faturamento']} />
          <Bar
            dataKey="revenue"
            fill={c.primary}
            radius={[0, 4, 4, 0]}
            label={{ position: 'right', fill: c.text, fontSize: 11, formatter: (v: unknown) => `R$${Math.round(Number(v) / 100)}` }}
          />
        </BarChart>
      </ResponsiveContainer>
    </Card>
  );
}

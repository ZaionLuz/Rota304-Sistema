import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { can, ROLE_LABEL, ROLES, type RestaurantSettings, type Role } from '@rota/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useMenu, useSettings, useTables } from '../lib/queries';
import { toast } from '../lib/toast';
import { Field, Modal, PageHeader, Spinner, Tabs } from '../components/ui';
import { MoneyInput } from '../components/MoneyInput';

type Tab = 'usuarios' | 'config' | 'setores' | 'auditoria' | 'backup';

export default function AdminPage() {
  const role = useAuth((s) => s.user?.role);
  const admin = can(role, 'admin.gerir');
  const [tab, setTab] = useState<Tab>(admin ? 'usuarios' : 'auditoria');
  const items = [
    ...(admin
      ? [
          { value: 'usuarios' as const, label: '👥 Usuários' },
          { value: 'config' as const, label: '🏪 Restaurante' },
          { value: 'setores' as const, label: '🗂 Setores' },
        ]
      : []),
    { value: 'auditoria' as const, label: '🔍 Auditoria' },
    ...(admin ? [{ value: 'backup' as const, label: '💾 Backup' }] : []),
  ];
  return (
    <>
      <PageHeader kicker="Bastidores" title="Administração">
        <Tabs value={tab} onChange={setTab} items={items} />
      </PageHeader>
      {tab === 'usuarios' && <Users />}
      {tab === 'config' && <Settings />}
      {tab === 'setores' && <Sectors />}
      {tab === 'auditoria' && <Audit />}
      {tab === 'backup' && <Backup />}
    </>
  );
}

interface U {
  id: number;
  name: string;
  username: string | null;
  role: Role;
  active: boolean;
  hasPin: boolean;
}
function Users() {
  const { data, isLoading } = useQuery({ queryKey: ['users'], queryFn: () => api.get<U[]>('/users') });
  const [edit, setEdit] = useState<(Partial<U> & { password?: string; pin?: string }) | null>(null);
  if (isLoading) return <Spinner />;
  return (
    <>
      <button className="btn-primary mb-3" onClick={() => setEdit({ name: '', role: 'GARCOM', active: true })}>
        + Usuário
      </button>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-muted">
            <tr>
              <th className="p-3">Nome</th>
              <th>Perfil</th>
              <th>Acesso</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data?.map((u) => (
              <tr key={u.id} className="border-t border-border">
                <td className="p-3 font-medium">{u.name}</td>
                <td>{ROLE_LABEL[u.role]}</td>
                <td className="text-muted">{[u.username, u.hasPin && 'PIN'].filter(Boolean).join(' + ') || '—'}</td>
                <td>
                  {u.active ? (
                    <span className="chip bg-success text-brand-cream">Ativo</span>
                  ) : (
                    <span className="chip bg-surface-2">Inativo</span>
                  )}
                </td>
                <td className="text-right">
                  <button className="btn-ghost m-1" onClick={() => setEdit(u)}>
                    Editar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && <UserModal u={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function UserModal({ u, onClose }: { u: Partial<U> & { password?: string; pin?: string }; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState(u);
  const waiter = f.role === 'GARCOM';
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: f.name,
        role: f.role,
        active: f.active,
        username: waiter ? null : f.username,
        password: f.password || null,
        pin: f.pin || null,
      };
      return f.id ? api.put(`/users/${f.id}`, body) : api.post('/users', body);
    },
    onSuccess: () => {
      toast('Usuário salvo', 'success');
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['waiters'] });
      onClose();
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={f.id ? 'Editar usuário' : 'Novo usuário'}
      footer={
        <button className="btn-primary" form="uf">
          Salvar
        </button>
      }
    >
      <form
        id="uf"
        className="grid grid-cols-2 gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div className="col-span-2">
          <Field label="Nome">
            <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
          </Field>
        </div>
        <Field label="Perfil">
          <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </Field>
        <label className="flex items-center gap-2 pt-6 text-text">
          <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Ativo
        </label>
        <Field label={f.id ? 'Novo PIN (vazio mantém)' : waiter ? 'PIN (4 a 6 dígitos)' : 'PIN (opcional, p/ lançar mesas)'}>
          <input
            inputMode="numeric"
            value={f.pin ?? ''}
            onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, '').slice(0, 6) })}
          />
        </Field>
        {!waiter && (
          <>
            <Field label="Usuário">
              <input value={f.username ?? ''} onChange={(e) => setF({ ...f, username: e.target.value })} autoComplete="off" />
            </Field>
            <Field label={f.id ? 'Nova senha (vazio mantém)' : 'Senha (mín. 6)'}>
              <input
                type="password"
                value={f.password ?? ''}
                onChange={(e) => setF({ ...f, password: e.target.value })}
                autoComplete="new-password"
              />
            </Field>
          </>
        )}
      </form>
    </Modal>
  );
}

function Settings() {
  const { data } = useSettings();
  const { data: menu } = useMenu();
  const qc = useQueryClient();
  const [f, setF] = useState<RestaurantSettings | null>(null);
  const s = f ?? data;
  const save = useMutation({
    mutationFn: () => api.put('/settings', s),
    onSuccess: () => {
      toast('Configurações salvas', 'success');
      qc.invalidateQueries({ queryKey: ['settings'] });
      setF(null);
    },
  });
  if (!s) return <Spinner />;
  const set = <K extends keyof RestaurantSettings>(k: K, v: RestaurantSettings[K]) => setF({ ...s, [k]: v });
  return (
    <form
      className="card grid max-w-3xl gap-4 p-5 md:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="flex items-center gap-4 md:col-span-2">
        <img src="/logo.jpg" alt="Logo" className="h-16 w-16 rounded-full border-2 border-primary" />
        <p className="text-sm text-muted">
          Logo e cores seguem a identidade do site (ver docs/identidade-visual.md). Para trocar a logo, substitua{' '}
          <code>apps/web/public/logo.jpg</code>.
        </p>
      </div>
      <Field label="Nome do restaurante">
        <input value={s.name} onChange={(e) => set('name', e.target.value)} />
      </Field>
      <Field label="CNPJ">
        <input value={s.cnpj} onChange={(e) => set('cnpj', e.target.value)} />
      </Field>
      <div className="md:col-span-2">
        <Field label="Endereço (sai na conta)">
          <input value={s.address} onChange={(e) => set('address', e.target.value)} />
        </Field>
      </div>
      <Field label="Taxa de serviço padrão (%)">
        <input
          type="number"
          step="0.5"
          value={s.serviceRate / 100}
          onChange={(e) => set('serviceRate', Math.round(+e.target.value * 100))}
        />
      </Field>
      <Field label="Alerta de atraso na cozinha (min)">
        <input type="number" value={s.delayMinutes} onChange={(e) => set('delayMinutes', +e.target.value)} />
      </Field>
      <label className="flex items-center gap-2 text-text">
        <input type="checkbox" checked={s.couvertEnabled} onChange={(e) => set('couvertEnabled', e.target.checked)} /> Cobrar couvert nas
        mesas
      </label>
      <Field label="Couvert por pessoa">
        <MoneyInput value={s.couvert} onChange={(v) => set('couvert', v)} />
      </Field>
      <Field label="Tolerância de reserva (min)">
        <input type="number" value={s.reservationToleranceMinutes} onChange={(e) => set('reservationToleranceMinutes', +e.target.value)} />
      </Field>
      <Field label="Chave PIX">
        <input value={s.pixKey} onChange={(e) => set('pixKey', e.target.value)} />
      </Field>
      <Field label="Cidade (PIX)">
        <input value={s.city} onChange={(e) => set('city', e.target.value)} />
      </Field>
      <fieldset className="rounded border border-border p-3 md:col-span-2">
        <legend className="px-1 font-head">Impressoras</legend>
        <p className="mb-2 text-xs text-muted">
          A impressão usa o diálogo do navegador (layout 80mm). Cadastre o nome da impressora térmica de cada ponto para referência da
          equipe.
        </p>
        {s.printers.map((p, i) => (
          <div key={i} className="mb-2 flex gap-2">
            <input
              className="flex-1"
              placeholder="Nome (ex.: Epson TM-T20 Cozinha)"
              value={p.name}
              onChange={(e) =>
                set(
                  'printers',
                  s.printers.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)),
                )
              }
            />
            <select
              value={p.kind}
              onChange={(e) =>
                set(
                  'printers',
                  s.printers.map((x, k) => (k === i ? { ...x, kind: e.target.value as 'conta' } : x)),
                )
              }
            >
              <option value="conta">Conta/caixa</option>
              <option value="producao">Produção</option>
            </select>
            {p.kind === 'producao' && (
              <select
                value={p.sectorId ?? ''}
                onChange={(e) =>
                  set(
                    'printers',
                    s.printers.map((x, k) => (k === i ? { ...x, sectorId: +e.target.value } : x)),
                  )
                }
              >
                {menu?.sectors.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              className="btn-ghost"
              aria-label="Remover impressora"
              onClick={() =>
                set(
                  'printers',
                  s.printers.filter((_, k) => k !== i),
                )
              }
            >
              ✕
            </button>
          </div>
        ))}
        <button type="button" className="btn-ghost" onClick={() => set('printers', [...s.printers, { name: '', kind: 'conta' }])}>
          + impressora
        </button>
      </fieldset>
      <button className="btn-primary md:col-span-2" disabled={!f || save.isPending}>
        Salvar configurações
      </button>
    </form>
  );
}

function Sectors() {
  const { data: menu } = useMenu();
  const { data: tables } = useTables();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🔥');
  const [area, setArea] = useState('');
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['menu'] });
    qc.invalidateQueries({ queryKey: ['tables'] });
  };
  const run = useMutation({
    mutationFn: (f: () => Promise<unknown>) => f(),
    onSuccess: () => {
      refresh();
      toast('Salvo', 'success');
    },
  });
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card p-4">
        <h2 className="mb-1 text-lg">Setores de produção</h2>
        <p className="mb-3 text-sm text-muted">Para onde vão os pedidos (cozinha, bar…). Cada setor tem sua tela no KDS.</p>
        <ul className="mb-3 space-y-2">
          {menu?.sectors.map((s) => (
            <li key={s.id} className="flex gap-2">
              <input
                className="w-16"
                defaultValue={s.icon}
                onBlur={(e) =>
                  e.target.value !== s.icon && run.mutate(() => api.put(`/menu/sectors/${s.id}`, { ...s, icon: e.target.value }))
                }
                aria-label="Ícone"
              />
              <input
                className="flex-1"
                defaultValue={s.name}
                onBlur={(e) =>
                  e.target.value !== s.name && run.mutate(() => api.put(`/menu/sectors/${s.id}`, { ...s, name: e.target.value }))
                }
                aria-label="Nome do setor"
              />
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run.mutate(() => api.post('/menu/sectors', { name, icon }));
            setName('');
          }}
        >
          <input className="w-16" value={icon} onChange={(e) => setIcon(e.target.value)} aria-label="Ícone" />
          <input className="flex-1" placeholder="Novo setor" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn-primary">+</button>
        </form>
      </section>
      <section className="card p-4">
        <h2 className="mb-1 text-lg">Setores do salão</h2>
        <p className="mb-3 text-sm text-muted">Áreas do mapa de mesas (salão, varanda, balcão…).</p>
        <ul className="mb-3 space-y-2">
          {tables?.areas.map((a) => (
            <li key={a.id} className="flex gap-2">
              <input
                className="flex-1"
                defaultValue={a.name}
                onBlur={(e) =>
                  e.target.value !== a.name && run.mutate(() => api.put(`/tables/areas/${a.id}`, { name: e.target.value, order: a.order }))
                }
                aria-label="Nome da área"
              />
              <button
                className="btn-ghost"
                onClick={() => run.mutate(() => api.del(`/tables/areas/${a.id}`))}
                aria-label={`Excluir ${a.name}`}
              >
                🗑
              </button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run.mutate(() => api.post('/tables/areas', { name: area, order: tables?.areas.length ?? 0 }));
            setArea('');
          }}
        >
          <input className="flex-1" placeholder="Nova área" value={area} onChange={(e) => setArea(e.target.value)} />
          <button className="btn-primary">+</button>
        </form>
      </section>
    </div>
  );
}

interface AuditRow {
  id: number;
  createdAt: string;
  userName: string | null;
  action: string;
  entity: string;
  entityId: number | null;
  details: string;
  authorizedBy: string | null;
}
function Audit() {
  const [q, setQ] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const { data } = useQuery({
    queryKey: ['audit', q, action, page],
    queryFn: () =>
      api.get<{ total: number; rows: AuditRow[]; actions: string[] }>(
        `/admin/audit?q=${encodeURIComponent(q)}&action=${action}&page=${page}`,
      ),
  });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <input
          className="min-w-[240px] flex-1"
          placeholder="🔎 Buscar por usuário, gerente, detalhe…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <select
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
          aria-label="Ação"
        >
          <option value="">Todas as ações</option>
          {data?.actions.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-muted">
            <tr>
              <th className="p-2">Quando</th>
              <th>Quem</th>
              <th>Ação</th>
              <th>Alvo</th>
              <th>Autorizado por</th>
              <th>Detalhes</th>
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.id} className="border-t border-border align-top">
                <td className="whitespace-nowrap p-2">
                  {new Date(r.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                </td>
                <td>{r.userName ?? '—'}</td>
                <td>
                  <span className="chip bg-surface-2">{r.action}</span>
                </td>
                <td>
                  {r.entity}
                  {r.entityId ? ` #${r.entityId}` : ''}
                </td>
                <td>{r.authorizedBy ? `🔒 ${r.authorizedBy}` : '—'}</td>
                <td className="max-w-md break-words font-mono text-xs text-muted">{r.details !== '{}' && r.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted">{data?.total ?? 0} registros</span>
        <button className="btn-ghost ml-auto" disabled={page === 1} onClick={() => setPage(page - 1)}>
          ‹ Anterior
        </button>
        <button className="btn-ghost" disabled={!data || page * 50 >= data.total} onClick={() => setPage(page + 1)}>
          Próxima ›
        </button>
      </div>
    </div>
  );
}

function Backup() {
  const [confirm, setConfirm] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const restore = useMutation({
    mutationFn: async () => {
      const data = await new Promise<string>((r) => {
        const fr = new FileReader();
        fr.onload = () => r(String(fr.result));
        fr.readAsDataURL(file!);
      });
      return api.post('/admin/restore', { data, confirm });
    },
    onSuccess: () => {
      toast('Backup restaurado. Recarregando…', 'success');
      setTimeout(() => location.reload(), 1500);
    },
  });
  return (
    <div className="grid max-w-3xl gap-4 md:grid-cols-2">
      <section className="card flex flex-col gap-3 p-5">
        <h2 className="text-lg">Fazer backup</h2>
        <p className="text-sm text-muted">
          Baixa uma cópia completa do banco (cardápio, vendas, caixa, usuários). Faça ao menos uma vez por dia e guarde fora do computador.
        </p>
        <button
          className="btn-primary"
          onClick={() =>
            api
              .download('/admin/backup', `rota304-backup-${new Date().toISOString().slice(0, 10)}.db`)
              .catch((e) => toast(e.message, 'error'))
          }
        >
          ⬇ Baixar backup
        </button>
      </section>
      <section className="card flex flex-col gap-3 border-danger p-5">
        <h2 className="text-lg">Restaurar backup</h2>
        <p className="text-sm text-muted">
          ⚠️ Substitui TODOS os dados atuais pelos do arquivo. Uma cópia do banco atual é guardada antes em <code>apps/server/backups</code>
          .
        </p>
        <input type="file" accept=".db" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <Field label='Digite "RESTAURAR" para confirmar'>
          <input value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <button className="btn-danger" disabled={!file || confirm !== 'RESTAURAR' || restore.isPending} onClick={() => restore.mutate()}>
          Restaurar
        </button>
      </section>
    </div>
  );
}

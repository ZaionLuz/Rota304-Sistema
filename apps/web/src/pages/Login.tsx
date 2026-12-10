import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth, type SessionUser } from '../lib/auth';
import { toastError } from '../lib/toast';
import { Field, Logo, Tabs } from '../components/ui';

type Resp = { token: string; user: SessionUser };

export default function Login() {
  const [mode, setMode] = useState<'pin' | 'senha'>('pin');
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[radial-gradient(ellipse_at_top,rgb(var(--c-primary)/0.18),transparent_60%)] p-4">
      <div className="card w-full max-w-md p-6">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <Logo size={96} />
          <p className="kicker">📍 BR-304, KM 58</p>
          <h1 className="font-display text-5xl leading-none">ROTA 304</h1>
          <p className="text-muted">Mesas e comandas — bora começar o turno?</p>
        </div>
        <Tabs
          value={mode}
          onChange={setMode}
          items={[
            { value: 'pin', label: 'Garçom (PIN)' },
            { value: 'senha', label: 'Usuário e senha' },
          ]}
        />
        <div className="mt-5">{mode === 'pin' ? <PinLogin /> : <PasswordLogin />}</div>
      </div>
    </main>
  );
}

function PinLogin() {
  const login = useAuth((s) => s.login);
  const { data: waiters = [] } = useQuery({
    queryKey: ['waiters'],
    queryFn: () => api.get<{ id: number; name: string }[]>('/auth/waiters'),
  });
  const [userId, setUserId] = useState<number | null>(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (p = pin) => {
    if (!userId || p.length < 4) return;
    setBusy(true);
    try {
      const r = await api.post<Resp>('/auth/pin', { userId, pin: p });
      login(r.token, r.user);
    } catch (e) {
      toastError(e);
      setPin('');
    } finally {
      setBusy(false);
    }
  };
  const press = (d: string) => {
    const p = (pin + d).slice(0, 6);
    setPin(p);
    if (p.length === 4) void submit(p);
  };

  if (!userId)
    return (
      <div className="grid grid-cols-2 gap-3">
        {waiters.map((w) => (
          <button key={w.id} className="btn-ghost !min-h-[64px] text-base" onClick={() => setUserId(w.id)}>
            🧑‍🍳 {w.name}
          </button>
        ))}
        {!waiters.length && <p className="col-span-2 text-center text-muted">Nenhum garçom cadastrado.</p>}
      </div>
    );
  return (
    <div className="flex flex-col items-center gap-4">
      <p className="font-head text-lg">{waiters.find((w) => w.id === userId)?.name}, digite seu PIN</p>
      <div className="flex gap-3" aria-label={`${pin.length} dígitos digitados`}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`h-4 w-4 rounded-full border-2 border-primary ${i < pin.length ? 'bg-primary' : ''}`} />
        ))}
      </div>
      <div className="grid w-full max-w-xs grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} disabled={busy} className="btn-ghost !min-h-[64px] font-mono text-2xl" onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <button
          className="btn-ghost !min-h-[64px]"
          onClick={() => {
            setUserId(null);
            setPin('');
          }}
        >
          Voltar
        </button>
        <button disabled={busy} className="btn-ghost !min-h-[64px] font-mono text-2xl" onClick={() => press('0')}>
          0
        </button>
        <button className="btn-ghost !min-h-[64px]" aria-label="Apagar" onClick={() => setPin(pin.slice(0, -1))}>
          ⌫
        </button>
      </div>
    </div>
  );
}

function PasswordLogin() {
  const login = useAuth((s) => s.login);
  const [username, setU] = useState('');
  const [password, setP] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const r = await api.post<Resp>('/auth/login', { username, password });
          login(r.token, r.user);
        } catch (err) {
          toastError(err);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Usuário">
        <input value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" autoFocus />
      </Field>
      <Field label="Senha">
        <input type="password" value={password} onChange={(e) => setP(e.target.value)} autoComplete="current-password" />
      </Field>
      <button className="btn-primary mt-2" disabled={busy}>
        {busy ? 'Entrando…' : 'Entrar'}
      </button>
    </form>
  );
}

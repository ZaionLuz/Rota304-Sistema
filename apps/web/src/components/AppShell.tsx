import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { can, ROLE_LABEL, type Permission } from '@rota/shared';
import { useAuth } from '../lib/auth';
import { applyTheme, getTheme } from '../lib/theme';
import { closeSocket, getSocket, useSocketEvent } from '../lib/socket';
import { pendingCount } from '../lib/api';
import { toast } from '../lib/toast';
import { Logo } from './ui';

export const NAV: { to: string; label: string; icon: string; perm: Permission; key?: string }[] = [
  { to: '/mesas', label: 'Mesas', icon: '🍽️', perm: 'mesas.ver', key: 'F2' },
  { to: '/comandas', label: 'Comandas', icon: '🧾', perm: 'comandas.lancar', key: 'F3' },
  { to: '/cozinha', label: 'Cozinha/Bar', icon: '🔥', perm: 'cozinha.ver', key: 'F4' },
  { to: '/caixa', label: 'Caixa', icon: '💰', perm: 'caixa.operar', key: 'F6' },
  { to: '/reservas', label: 'Reservas', icon: '📅', perm: 'reservas.gerir', key: 'F7' },
  { to: '/cardapio', label: 'Cardápio', icon: '📋', perm: 'cardapio.editar', key: 'F8' },
  { to: '/relatorios', label: 'Relatórios', icon: '📊', perm: 'relatorios.ver', key: 'F9' },
  { to: '/admin', label: 'Admin', icon: '⚙️', perm: 'auditoria.ver', key: 'F10' },
];

export default function AppShell() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [theme, setTheme] = useState(getTheme());
  const [online, setOnline] = useState(navigator.onLine);
  const [pending, setPending] = useState(pendingCount());
  const [tv, setTv] = useState(false);
  useEffect(() => {
    const f = () => setTv(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  const items = NAV.filter((n) => can(user?.role, n.perm));

  useEffect(() => {
    getSocket();
    const on = () => setOnline(true),
      off = () => setOnline(false),
      q = () => setPending(pendingCount());
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    window.addEventListener('fila-offline', q);
    const keys = (e: KeyboardEvent) => {
      const n = items.find((i) => i.key === e.key);
      if (n) {
        e.preventDefault();
        nav(n.to);
      }
    };
    window.addEventListener('keydown', keys);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      window.removeEventListener('fila-offline', q);
      window.removeEventListener('keydown', keys);
    };
  }, [items, nav]);

  useSocketEvent<{ text: string; kind?: 'success' | 'info' | 'warning' }>('notify', (n) => {
    toast(n.text, n.kind ?? 'info');
    if ('vibrate' in navigator) navigator.vibrate?.(200);
  });

  return (
    <div className="flex min-h-dvh">
      <aside
        className={`sticky top-0 hidden h-dvh ${tv ? '!hidden' : ''} w-56 shrink-0 flex-col border-r border-border bg-surface p-3 md:flex`}
      >
        <div className="mb-6 flex items-center gap-3 px-2">
          <Logo />
          <span className="font-display text-3xl leading-none">ROTA 304</span>
        </div>
        <nav className="flex flex-1 flex-col gap-1" aria-label="Principal">
          {items.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) =>
                `btn justify-start ${isActive ? 'bg-primary text-on-primary' : 'text-muted hover:bg-surface-2 hover:text-text'}`
              }
            >
              <span aria-hidden>{n.icon}</span>
              {n.label}
              <span className="ml-auto font-mono text-[10px] opacity-60">{n.key}</span>
            </NavLink>
          ))}
        </nav>
        <UserBox />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={`sticky top-0 z-20 ${tv ? '!hidden' : ''} flex items-center gap-2 border-b border-border bg-bg/90 px-4 py-2 backdrop-blur`}
        >
          <div className="flex items-center gap-2 md:hidden">
            <Logo size={32} />
            <span className="font-display text-2xl">ROTA 304</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {!online && <span className="chip bg-danger text-brand-cream">● Offline</span>}
            {pending > 0 && <span className="chip bg-warning text-brand-asphalt">{pending} p/ sincronizar</span>}
            <button
              className="btn-ghost !px-3"
              aria-label="Alternar tema"
              onClick={() => {
                const t = theme === 'dark' ? 'light' : 'dark';
                applyTheme(t);
                setTheme(t);
              }}
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>
            <button
              className="btn-ghost md:hidden"
              onClick={() => {
                closeSocket();
                logout();
              }}
            >
              Sair
            </button>
          </div>
        </header>
        <main className="flex-1 p-4 pb-24 md:p-6 md:pb-6">
          <Outlet />
        </main>
      </div>
      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-surface md:hidden">
        {items.slice(0, 5).map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            className={({ isActive }) =>
              `flex min-h-[56px] flex-1 flex-col items-center justify-center text-xs ${isActive ? 'text-primary' : 'text-muted'}`
            }
          >
            <span className="text-xl" aria-hidden>
              {n.icon}
            </span>
            {n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function UserBox() {
  const { user, logout } = useAuth();
  return (
    <div className="mt-4 rounded border border-border p-3">
      <p className="font-head">{user?.name}</p>
      <p className="text-xs text-muted">{user && ROLE_LABEL[user.role]}</p>
      <button
        className="btn-ghost mt-2 w-full"
        onClick={() => {
          closeSocket();
          logout();
        }}
      >
        Sair
      </button>
    </div>
  );
}

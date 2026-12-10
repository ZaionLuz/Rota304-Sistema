import { create } from 'zustand';
import type { Role } from '@rota/shared';

export interface SessionUser {
  id: number;
  name: string;
  role: Role;
}
interface AuthState {
  token: string | null;
  user: SessionUser | null;
  login: (t: string, u: SessionUser) => void;
  logout: () => void;
}
const saved = JSON.parse(localStorage.getItem('rota304.session') ?? 'null');

export const useAuth = create<AuthState>((set) => ({
  token: saved?.token ?? null,
  user: saved?.user ?? null,
  login: (token, user) => {
    localStorage.setItem('rota304.session', JSON.stringify({ token, user }));
    set({ token, user });
  },
  logout: () => {
    localStorage.removeItem('rota304.session');
    set({ token: null, user: null });
  },
}));

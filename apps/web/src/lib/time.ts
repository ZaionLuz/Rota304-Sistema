import { useEffect, useState } from 'react';
/** Re-renderiza a cada `ms` (cronômetros) */
export function useNow(ms = 15000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
export function elapsed(from: string | Date, now = Date.now()) {
  const m = Math.max(0, Math.floor((now - new Date(from).getTime()) / 60000));
  return m < 60 ? `${m}min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
}
export const minutesSince = (from: string | Date, now = Date.now()) => Math.floor((now - new Date(from).getTime()) / 60000);
export const hhmm = (d: string | Date) => new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
export const dateBR = (d: string | Date) => new Date(d).toLocaleDateString('pt-BR');

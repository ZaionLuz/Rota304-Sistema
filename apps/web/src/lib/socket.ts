import { io, type Socket } from 'socket.io-client';
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from './auth';

let socket: Socket | null = null;
export function getSocket() {
  const token = useAuth.getState().token;
  if (!socket && token) socket = io({ auth: { token }, transports: ['websocket', 'polling'] });
  return socket;
}
export function closeSocket() {
  socket?.disconnect();
  socket = null;
}

/** Escuta um evento do servidor */
export function useSocketEvent<T = unknown>(event: string, handler: (data: T) => void) {
  useEffect(() => {
    const s = getSocket();
    s?.on(event, handler);
    return () => {
      s?.off(event, handler);
    };
  }, [event, handler]);
}

/** Invalida queries quando o servidor avisa mudanças (tempo real) */
export function useLiveInvalidate(events: string[], keys: string[][]) {
  const qc = useQueryClient();
  useEffect(() => {
    const s = getSocket();
    const fn = () => keys.forEach((k) => qc.invalidateQueries({ queryKey: k }));
    events.forEach((e) => s?.on(e, fn));
    return () => events.forEach((e) => s?.off(e, fn));
  }, [qc, events.join(), keys.map((k) => k.join('/')).join()]); // eslint-disable-line react-hooks/exhaustive-deps
}

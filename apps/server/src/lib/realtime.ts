import type { Server } from 'socket.io';
import { verifyToken } from './auth';

let io: Server | null = null;
export function attachRealtime(server: Server) {
  io = server;
  io.use((socket, next) => {
    try {
      socket.data.user = verifyToken(String(socket.handshake.auth?.token ?? ''));
      next();
    } catch {
      next(new Error('não autorizado'));
    }
  });
  io.on('connection', (s) => s.join(`user:${s.data.user.id}`));
}
/** Eventos: tables, orders, kitchen, menu, reservations, cash, settings, notify */
export const emit = (event: string, payload: unknown = {}) => io?.emit(event, payload);
export const emitTo = (userId: number, event: string, payload: unknown) => io?.to(`user:${userId}`).emit(event, payload);

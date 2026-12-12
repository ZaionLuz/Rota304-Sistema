/* "Servidor" socket.io do modo demo: repassa eventos para as telas abertas (e outras abas). */
import { bus } from './bus';
export class Server {
  use() { return this; }
  on() { return this; }
  to() { return this; }
  emit(event: string, payload: unknown) { bus.emit(event, payload, true); return true; }
}

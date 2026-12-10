import http from 'node:http';
import { Server } from 'socket.io';
import { createApp } from './app';
import { attachRealtime } from './lib/realtime';
import { startWatchers } from './watchers';

const port = Number(process.env.PORT) || 3304;
const server = http.createServer(createApp());
attachRealtime(new Server(server, { cors: { origin: '*' } }));
startWatchers();
server.listen(port, '0.0.0.0', () => console.log(`🔥 Rota 304 API em http://localhost:${port}`));

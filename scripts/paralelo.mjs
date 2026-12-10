// Roda vários comandos npm em paralelo sem depender de cmd.exe/shell (funciona em qualquer Windows).
// Uso: node scripts/paralelo.mjs "nome|run dev -w apps/server" "nome2|exec -y cloudflared -- tunnel ..."
import { spawn } from 'node:child_process';

const npmCli = process.env.npm_execpath; // caminho do npm-cli.js, definido pelo próprio npm
if (!npmCli) { console.error('Rode via npm (ex.: npm run dev)'); process.exit(1); }
const cores = ['\x1b[33m', '\x1b[35m', '\x1b[36m'];
const filhos = process.argv.slice(2).map((arg, i) => {
  const [nome, cmd] = arg.split('|');
  const p = spawn(process.execPath, [npmCli, ...cmd.split(' ')], { stdio: ['inherit', 'pipe', 'pipe'], env: process.env });
  const out = (s) => String(s).split(/\r?\n/).filter(Boolean).forEach((l) => console.log(`${cores[i % 3]}[${nome}]\x1b[0m ${l}`));
  p.stdout.on('data', out); p.stderr.on('data', out);
  p.on('exit', (code) => { console.log(`[${nome}] terminou (código ${code})`); filhos.forEach((f) => f.kill()); process.exit(code ?? 0); });
  return p;
});
process.on('SIGINT', () => { filhos.forEach((f) => f.kill()); process.exit(0); });

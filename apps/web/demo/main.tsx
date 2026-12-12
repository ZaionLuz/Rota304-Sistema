import { installDemo, resetDemo } from './server';
import './banner.css';

await installDemo();
await import('../src/main');

const bar = document.createElement('div');
bar.className = 'demo-banner';
bar.innerHTML = `<span><b>Modo demo</b> · o sistema roda inteiro no seu navegador. Garçom: <b>Guilherme</b>, PIN <b>1234</b> · Gerente: <b>gerente</b> / <b>gerente123</b> · Abra a <b>Cozinha</b> em outra aba para ver os pedidos chegando ao vivo.</span><button type="button">Recomeçar</button>`;
bar.querySelector('button')!.onclick = () => { if (confirm('Apagar tudo o que você fez na demo e recomeçar?')) resetDemo(); };
document.body.prepend(bar);

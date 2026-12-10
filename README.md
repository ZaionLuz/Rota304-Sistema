# Rota 304 — Sistema de Mesas e Comandas

Sistema completo de salão para o restaurante **Rota 304** (BR-304, KM 58 — Aracati/CE): mapa de mesas, comandas, cozinha/bar em tempo real, fechamento de conta, caixa, reservas, relatórios e administração. Usa a mesma identidade visual do [site do restaurante](https://zaionluz.github.io/Rota304---Site/) — veja [`docs/identidade-visual.md`](docs/identidade-visual.md).

## Como rodar

Requisitos: **Node.js 20+** e npm.

```bash
npm install
npm run dev
```

Pronto. O comando cria o banco SQLite (se não existir), carrega os dados de exemplo e sobe:

- **App:** http://localhost:5173 (no celular/tablet da mesma rede: `http://IP-DO-COMPUTADOR:5173`)
- **API:** http://localhost:3304

### Usuários de exemplo

| Perfil        | Acesso                                                      |
| ------------- | ----------------------------------------------------------- |
| Dono (Admin)  | **Guilherme** — PIN `1234` (aba Garçom) ou `guilherme` / `guilherme123` |
| Caixa         | `caixa` / `caixa123`                                        |
| Cozinha/Bar   | `cozinha` / `cozinha123`                                    |
| Gerente       | `gerente` / `gerente123` (autoriza ações sensíveis)         |

> Troque todas as senhas em **Admin → Usuários** e o `JWT_SECRET` em `apps/server/.env` antes de usar de verdade.

### Outros comandos

| Comando                           | O que faz                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------ |
| `npm test`                        | Testes automatizados (regras de cálculo + fluxos da API, em banco de teste separado) |
| `npm run lint` / `npm run format` | ESLint / Prettier                                                                    |
| `npm run typecheck`               | Checagem de tipos do front e do back                                                 |
| `npm start`                       | Build de produção; a API passa a servir o app em http://localhost:3304               |

**Zerar os dados de exemplo:** pare o sistema, apague `apps/server/prisma/rota304.db` e rode `npm run dev` de novo.

## Colocar no ar (site de verdade, grátis)

Usa **Render** (hospeda o sistema) + **Neon** (banco PostgreSQL grátis e permanente). O projeto já vem pronto (`render.yaml`).

1. **Banco:** crie conta em neon.tech → *New Project* (região São Paulo, se houver) → copie a *connection string* (`postgresql://...`).
2. **Sistema:** em render.com → *New* → *Blueprint* → escolha o repositório `Rota304-Sistema` e a branch → quando pedir `DATABASE_URL`, cole a string do Neon → *Apply*.
3. Aguarde o build (~5 min). O endereço fica tipo `https://rota304.onrender.com`. Abra no celular e "Adicionar à tela inicial".

Observações:
- No plano grátis o Render "dorme" após 15 min sem uso: o primeiro acesso demora ~1 min. Para uso diário no restaurante, use o plano pago mais barato (sem sono).
- `SEED_DEMO=true` carrega 30 dias de vendas fictícias para demonstração. Para começar a usar de verdade: no Neon apague e recrie o banco (ou crie outro), mude `SEED_DEMO` para `false` no Render e reinicie.
- Fotos de produtos enviadas ficam no disco do servidor, que no Render grátis é apagado a cada deploy.
- Troque a senha do Guilherme e dos demais usuários assim que publicar.

## Link HTTPS para testar no celular (demo)

```bash
npm run demo
```

Compila o app, sobe em http://localhost:3304 e cria um túnel HTTPS gratuito (Cloudflare). No terminal aparece um link `https://xxxx.trycloudflare.com`: abra no celular (funciona até no 4G) e use "Adicionar à tela inicial". O link muda a cada execução e some quando você fecha o terminal (Ctrl+C). Quem tiver o link acessa a tela de login, então use só para testes.

## Instalar no celular/tablet (PWA)

Em produção (`npm start`, servido por HTTPS ou `localhost`), abra o endereço no Chrome/Safari e use **"Adicionar à tela inicial"**. O app abre em tela cheia com o ícone da Rota 304.

**Sem internet:** cardápio e mapa ficam em cache; itens lançados sem conexão ficam guardados no aparelho (aviso "p/ sincronizar" no topo) e são enviados sozinhos quando a conexão volta.

## Funcionalidades

- **Mapa de mesas** por setor (Salão, Varanda, Balcão), arrastável no modo edição, mesas redondas/quadradas/retangulares, cor por status (livre, ocupada, aguardando pedido, pedido pronto, pedindo a conta, reservada), valor parcial, pessoas, tempo e garçom. Juntar/separar, trocar de mesa, transferir garçom. No celular abre em modo lista.
- **Comandas** por mesa ou avulsas (balcão, retirada, delivery); busca rápida, categorias e destaques; variações, adicionais e observações rápidas; envio para produção por setor com um toque; cancelar item (motivo + senha do gerente), transferir itens e dividir comanda.
- **Cardápio**: categorias, produtos com foto, setor, pausa, destaque, variações, adicionais, estoque com alerta de baixo estoque, ficha técnica; importação/exportação CSV.
- **Cozinha/Bar (KDS)**: cards em tempo real por setor, cronômetro, alerta de atraso configurável, som e piscada para pedido novo, aviso ao garçom quando fica pronto, impressão da comanda de produção, modo tela cheia.
- **Fechamento**: taxa de serviço opcional, desconto (R$ ou %, com senha do gerente), couvert, divisão igual/por pessoa/por itens, várias formas de pagamento, QR Code PIX, troco, pagamento parcial, pré-conta e conta em layout térmico 80mm. Tudo numa transação.
- **Caixa**: abertura, sangria, suprimento, conferência por forma de pagamento, relatório com diferenças, histórico, reimpressão e reabertura de contas.
- **Reservas** por data/hora, mesa, telefone e pessoas; aparecem no mapa, com alerta de atraso; "Chegou" já abre a comanda.
- **Relatórios** (gerente/admin): vendas por dia/semana/mês, ticket médio, mais vendidos, categorias, garçons, formas de pagamento, tempo de preparo, giro de mesas, horários de pico, cancelamentos e descontos; exportação CSV e PDF.
- **Administração**: usuários e perfis, configurações do restaurante (taxa, couvert, PIX, impressoras, tolerâncias), setores, backup/restauração e auditoria pesquisável.
- **Atalhos (desktop)**: F2 Mesas · F3 Comandas · F4 Cozinha · F6 Caixa · F7 Reservas · F8 Cardápio · F9 Relatórios · F10 Admin · F12 Fechar conta (na comanda).
- Tema **escuro** (igual ao site) e **claro**, botão ☀️/🌙 no topo.

## Perfis e permissões

|                                 | Garçom | Caixa | Cozinha | Gerente | Admin |
| ------------------------------- | :----: | :---: | :-----: | :-----: | :---: |
| Mapa, comandas, reservas        |   ✔    |   ✔   |         |    ✔    |   ✔   |
| Fechar conta, caixa             |        |   ✔   |         |    ✔    |   ✔   |
| Cozinha/Bar (KDS)               |        |       |    ✔    |    ✔    |   ✔   |
| Cardápio, layout das mesas      |        |       |         |    ✔    |   ✔   |
| Relatórios, auditoria           |        |       |         |    ✔    |   ✔   |
| Usuários, configurações, backup |        |       |         |         |   ✔   |

Ações sensíveis — **cancelar item, cancelar comanda com itens enviados, dar desconto, reabrir conta, estornar pagamento** — pedem usuário e senha de um gerente/admin na hora, e ficam no log de auditoria com quem fez e quem autorizou.

## Arquitetura

```
packages/shared   Regras de negócio puras (cálculo de conta, divisão, troco, PIX), tipos, perfis e validações (zod) — usadas no front e no back
apps/server       Node + Express + Prisma (SQLite) + Socket.IO
  src/modules     auth, users, menu, tables, orders, kitchen, billing, cash, reservations, reports, admin, settings
  src/services    regras com banco (comandas, caixa, estrutura NFC-e)
  prisma/         schema, seed (dados de exemplo)
  test/           testes de fluxo da API
apps/web          React + Vite + TypeScript + Tailwind + TanStack Query + PWA
  src/styles/tokens.css   ÚNICA fonte de cores/fontes (tokens extraídos do site)
```

Valores em dinheiro são sempre **centavos inteiros**. Tempo real: o servidor emite eventos (`tables`, `orders`, `kitchen`, `menu`, `cash`…) e as telas recarregam o que mudou.

### Trocar SQLite por PostgreSQL

1. Em `apps/server/prisma/schema.prisma`, troque `provider = "sqlite"` por `"postgresql"` (opcional: trocar campos `*Json String` por `Json`).
2. Em `apps/server/.env`: `DATABASE_URL="postgresql://usuario:senha@host:5432/rota304"`.
3. `npm run dev` (o `prisma db push` cria as tabelas). O backup pelo sistema é só para SQLite; no Postgres use `pg_dump`.

### NFC-e

Não há integração fiscal ativa ("documento sem valor fiscal" na conta). A estrutura está pronta: tabela `FiscalDocument` e a interface `FiscalProvider` em `apps/server/src/services/fiscal.ts`. Ao registrar um provedor, cada fechamento cria o documento como `PENDENTE`.

## Decisões tomadas (padrões de restaurante brasileiro)

- **Taxa de serviço** de 10%, opcional, só para mesas (balcão/retirada/delivery começam sem). Incide sobre o subtotal **já com desconto**; o couvert não entra na base.
- **Desconto** sempre exige senha de gerente; remover a taxa de serviço não exige (é direito do cliente), mas fica registrado.
- **Arredondamento** na divisão: centavos que sobram vão para as primeiras pessoas; a soma das partes é sempre exatamente o total.
- **Divisão por itens**: itens compartilhados são rateados; taxa, desconto e couvert são distribuídos proporcionalmente ao consumo.
- **Troco** só em dinheiro; outras formas não podem passar do valor devido.
- **Dividir comanda** cria uma nova comanda avulsa (ex.: "Tião (mesa 5)") com os itens escolhidos — conta separada.
- **Juntar mesas** unifica as comandas abertas na mesa principal; separar libera as outras mesas.
- **Status "aguardando pedido"**: mesa aberta sem itens ou com itens ainda não enviados.
- **Estoque** é baixado ao enviar para produção e devolvido se o item for cancelado.
- **Fechamento** exige caixa aberto e nenhum item pendente de envio.
- **Reabrir conta** estorna todos os pagamentos dela no caixa.
- Comanda aberta por engano (nada enviado) pode ser cancelada sem senha.
- Reserva bloqueia a mesa por ±2 h e aparece no mapa até 2 h antes; atrasa depois da tolerância (15 min padrão).
- Impressão via diálogo do navegador em layout 80mm (funciona com qualquer térmica instalada no sistema), sem driver específico.
- CSV com separador `;` e BOM (abre direto no Excel em português).

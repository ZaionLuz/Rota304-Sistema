# Identidade visual — Rota 304

Extraída de `Rota304---Site/index.html` (CSS em `:root`, logo embutida em base64).
Fonte única de verdade no sistema: `apps/web/src/styles/tokens.css` (consumido pelo Tailwind em `apps/web/tailwind.config.ts`).

## Paleta

| Token                    | Hex               | Uso                               |
| ------------------------ | ----------------- | --------------------------------- |
| asphalt                  | #2B1B10           | fundo (tema escuro)               |
| asphalt-2                | #3A2615           | superfícies/cards                 |
| asphalt-3                | #4A3018           | bordas, superfície elevada        |
| cream                    | #F6F1E4           | texto (escuro) / fundo (claro)    |
| cream-dim                | #D8C7AC           | texto secundário                  |
| orange                   | #F0790F           | **principal** — botões, destaques |
| orange-dark              | #C25E0A           | hover, sombra dos botões          |
| orange-light             | #FFA84D           | realces                           |
| amber                    | #B8722B           | **secundária**                    |
| amber-dark / amber-light | #8A5620 / #D99A4E | variações, alerta                 |
| steel                    | #B9BEC4           | informação neutra                 |
| ember                    | #C24429           | erro / cancelamento               |
| green                    | #7A9A55           | sucesso / livre                   |

## Tipografia (Google Fonts)

- **Bebas Neue** — display (títulos grandes, números de mesa)
- **Oswald** 500–700 — cabeçalhos, botões
- **Inter** 400–700 — texto
- **Space Mono** — números, valores, cronômetros (estilo "placa de KM")

## Formas

- Raios: 4/6/8/14px e pílula (999px); badges circulares.
- Sombras: cards `0 8px 24px rgba(0,0,0,.4)`; botão laranja `0 6px 18px rgba(194,94,10,.35)` + brilho interno.
- Botões: laranja sólido, texto escuro, Oswald em caixa alta.

## Logo e ícones

- Logo escudo "ROTA 304 — Restaurante e Churrascaria" → `apps/web/public/logo.jpg` (+ ícones PWA 192/512).
- Site usa emojis como ícones (☕ 🍚 🔥 📍); o sistema usa a mesma linguagem nos setores/categorias.

## Tom de voz

Informal, nordestino, de estrada: "Não passe direto", "Bora garantir a mesa", "a mesa te espera". Mensagens do sistema seguem esse tom, sem perder clareza.

## Acessibilidade

- Tema escuro: texto asfalto sobre laranja = 5,9:1; creme sobre asfalto > 12:1.
- Tema claro: o laranja-escuro do site dá só 3,8:1 com creme, então o principal usa **orange-deep #A04C08** (derivado, 5,9:1 com branco/creme ~5,2:1).
- Foco visível em laranja em todos os elementos; alvos de toque ≥ 44px.

## Temas

Escuro (padrão, idêntico ao site) e claro (creme como fundo, laranja-escuro como principal para manter contraste AA).

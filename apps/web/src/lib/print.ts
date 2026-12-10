import {
  formatBRL,
  ORDER_TYPE_LABEL,
  PAYMENT_LABEL,
  type BillTotals,
  type ItemOption,
  type PaymentMethod,
  type RestaurantSettings,
} from '@rota/shared';
import type { Order } from './types';

/** Layout térmico 80mm (~48 colunas). Impressão via iframe oculto + window.print(). */
const CSS = `@page{size:80mm auto;margin:3mm}*{box-sizing:border-box}body{width:74mm;margin:0;font:12px/1.35 'Space Mono',monospace;color:#000}
h1{font:700 18px/1.1 sans-serif;text-align:center;margin:0}h2{font:700 15px sans-serif;margin:4px 0;text-align:center}.c{text-align:center}.r{text-align:right}
.row{display:flex;justify-content:space-between;gap:6px}.big{font-size:16px;font-weight:700}hr{border:0;border-top:1px dashed #000;margin:6px 0}
.it{font-size:15px;font-weight:700;margin-top:4px}.ob{padding-left:12px}.note{padding-left:12px;font-weight:700}`;

function printHtml(body: string) {
  const f = document.createElement('iframe');
  Object.assign(f.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  document.body.appendChild(f);
  const d = f.contentDocument!;
  d.open();
  d.write(`<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${body}</body></html>`);
  d.close();
  setTimeout(() => {
    f.contentWindow?.focus();
    f.contentWindow?.print();
    setTimeout(() => f.remove(), 1500);
  }, 250);
}
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
const now = () => new Date().toLocaleString('pt-BR');
const title = (o: Pick<Order, 'type' | 'table' | 'customerName' | 'id'>) =>
  o.table ? `MESA ${o.table.number}` : `${ORDER_TYPE_LABEL[o.type].toUpperCase()} - ${o.customerName ?? '#' + o.id}`;

export function printBill(
  o: Order,
  t: BillTotals,
  s: RestaurantSettings,
  opts: { payments?: { method: PaymentMethod; amount: number; change?: number }[]; split?: number[]; preview?: boolean } = {},
) {
  const items = o.items
    .filter((i) => i.status !== 'CANCELED')
    .map(
      (i) => `
    <div class="row"><span>${i.qty}x ${esc(i.name)}</span><span>${formatBRL(i.unitPrice * i.qty)}</span></div>
    ${i.options.map((op: ItemOption) => `<div class="ob">${esc(op.label)}</div>`).join('')}`,
    )
    .join('');
  printHtml(`
    <h1>${esc(s.name.toUpperCase())}</h1><div class="c">${esc(s.address)}</div>${s.cnpj ? `<div class="c">CNPJ ${esc(s.cnpj)}</div>` : ''}<hr>
    <h2>${opts.preview ? 'CONFERÊNCIA DE CONTA' : 'CONTA'} - ${esc(title(o))}</h2>
    <div class="row"><span>Comanda #${o.id}</span><span>${o.people} pessoa(s)</span></div><div class="row"><span>Garçom: ${esc(o.waiter.name)}</span><span>${now()}</span></div><hr>
    ${items}<hr>
    <div class="row"><span>Subtotal</span><span>${formatBRL(t.subtotal)}</span></div>
    ${t.discount ? `<div class="row"><span>Desconto</span><span>-${formatBRL(t.discount)}</span></div>` : ''}
    ${t.service ? `<div class="row"><span>Serviço (${o.serviceRate / 100}%) opcional</span><span>${formatBRL(t.service)}</span></div>` : ''}
    ${t.couvert ? `<div class="row"><span>Couvert</span><span>${formatBRL(t.couvert)}</span></div>` : ''}
    <div class="row big"><span>TOTAL</span><span>${formatBRL(t.total)}</span></div>
    ${opts.split && opts.split.length > 1 ? `<hr><div>Divisão:</div>${opts.split.map((v, i) => `<div class="row"><span>Pessoa ${i + 1}</span><span>${formatBRL(v)}</span></div>`).join('')}` : ''}
    ${
      opts.payments?.length
        ? `<hr>${opts.payments.map((p) => `<div class="row"><span>${PAYMENT_LABEL[p.method]}</span><span>${formatBRL(p.amount)}</span></div>`).join('')}
      ${opts.payments.some((p) => p.change) ? `<div class="row"><span>Troco</span><span>${formatBRL(opts.payments.reduce((a, p) => a + (p.change ?? 0), 0))}</span></div>` : ''}`
        : ''
    }
    <hr><div class="c">Documento sem valor fiscal</div><div class="c">Obrigado pela parada! Volte sempre.</div><div class="c">BR-304, a parada certa no meio do caminho</div>`);
}

export interface PrintableTicket {
  id: number;
  label: string;
  createdAt: string;
  sector: { name: string };
  order: { id: number; waiter: { name: string } };
  items: { name: string; qty: number; notes: string; options: ItemOption[]; status: string }[];
}
export function printTicket(t: PrintableTicket) {
  printHtml(`
    <h2>${esc(t.sector.name.toUpperCase())}</h2><h1>${esc(t.label.toUpperCase())}</h1>
    <div class="row"><span>Pedido ${t.id} / Cmd #${t.order.id}</span><span>${new Date(t.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span></div>
    <div>Garçom: ${esc(t.order.waiter.name)}</div><hr>
    ${t.items
      .filter((i) => i.status !== 'CANCELED')
      .map(
        (i) => `<div class="it">${i.qty}x ${esc(i.name)}</div>
      ${i.options.map((o) => `<div class="ob">${esc(o.label)}</div>`).join('')}${i.notes ? `<div class="note">** ${esc(i.notes)} **</div>` : ''}`,
      )
      .join('')}
    <hr><div class="c">${now()}</div>`);
}

/** Relatório de fechamento de caixa */
export function printCashReport(html: string) {
  printHtml(html);
}

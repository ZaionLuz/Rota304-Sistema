/** Gera payload PIX "copia e cola" (BR Code estático, padrão EMV do Bacen). */
const f = (id: string, v: string) => id + String(v.length).padStart(2, '0') + v;
export function crc16(s: string) {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
  }
  return (crc & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}
const clean = (s: string, n: number) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .toUpperCase()
    .slice(0, n);
export function pixPayload(o: { key: string; name: string; city: string; amountCents: number; txid?: string }) {
  const p =
    f('00', '01') +
    f('26', f('00', 'br.gov.bcb.pix') + f('01', o.key)) +
    f('52', '0000') +
    f('53', '986') +
    f('54', (o.amountCents / 100).toFixed(2)) +
    f('58', 'BR') +
    f('59', clean(o.name, 25) || 'ROTA 304') +
    f('60', clean(o.city, 15) || 'ARACATI') +
    f('62', f('05', (o.txid ?? '***').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***')) +
    '6304';
  return p + crc16(p);
}

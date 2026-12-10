/** Todos os valores em centavos (inteiros). */
export const formatBRL = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** "12,50" | "12.50" | "1.234,56" -> centavos */
export function parseBRL(input: string): number {
  const s = input.replace(/[^\d,.-]/g, '');
  if (!s) return 0;
  const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const n = Number(normalized);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/** basis points: 1000 = 10% */
export const applyRate = (cents: number, bp: number) => Math.round((cents * bp) / 10000);

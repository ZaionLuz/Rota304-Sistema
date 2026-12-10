export type Theme = 'dark' | 'light';
export const getTheme = (): Theme => (localStorage.getItem('rota304.tema') as Theme) || 'dark';
export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  localStorage.setItem('rota304.tema', t);
}
applyTheme(getTheme());

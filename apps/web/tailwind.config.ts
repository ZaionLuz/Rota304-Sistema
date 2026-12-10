import type { Config } from 'tailwindcss';
// Cores vêm EXCLUSIVAMENTE de src/styles/tokens.css
const c = (v: string) => `rgb(var(--${v}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  safelist: [{ pattern: /(bg|border|text)-status-(LIVRE|OCUPADA|AGUARDANDO|PRONTO|CONTA|RESERVADA)/ }],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      bg: c('c-bg'),
      surface: c('c-surface'),
      'surface-2': c('c-surface-2'),
      text: c('c-text'),
      muted: c('c-muted'),
      primary: { DEFAULT: c('c-primary'), strong: c('c-primary-strong'), soft: c('c-primary-soft') },
      secondary: c('c-secondary'),
      accent: c('c-accent'),
      border: c('c-border'),
      'on-primary': c('c-on-primary'),
      success: c('c-success'),
      danger: c('c-danger'),
      warning: c('c-warning'),
      info: c('c-info'),
      status: {
        LIVRE: c('s-livre'),
        OCUPADA: c('s-ocupada'),
        AGUARDANDO: c('s-aguardando'),
        PRONTO: c('s-pronto'),
        CONTA: c('s-conta'),
        RESERVADA: c('s-reservada'),
      },
      // paleta fixa do site (gráficos, status)
      brand: {
        asphalt: c('r-asphalt'),
        cream: c('r-cream'),
        amber: c('r-amber'),
        'amber-light': c('r-amber-light'),
        'amber-dark': c('r-amber-dark'),
        orange: c('r-orange'),
        'orange-light': c('r-orange-light'),
        'orange-dark': c('r-orange-dark'),
        steel: c('r-steel'),
        ember: c('r-ember'),
        green: c('r-green'),
      },
    },
    fontFamily: { display: 'var(--font-display)', head: 'var(--font-head)', body: 'var(--font-body)', mono: 'var(--font-mono)' },
    borderRadius: { none: '0', sm: 'var(--radius-sm)', DEFAULT: 'var(--radius)', lg: 'var(--radius-lg)', full: 'var(--radius-pill)' },
    extend: { boxShadow: { card: 'var(--shadow-card)', btn: 'var(--shadow-btn)', 'btn-hover': 'var(--shadow-btn-hover)' } },
  },
} satisfies Config;

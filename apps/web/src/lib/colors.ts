import { useEffect, useState } from 'react';
/** Lê cores dos tokens CSS (respeita o tema) para bibliotecas que exigem valores literais (gráficos). */
const read = (v: string) => `rgb(${getComputedStyle(document.documentElement).getPropertyValue(v).trim()})`;
export function useTokenColors() {
  const get = () => ({
    primary: read('--c-primary'),
    text: read('--c-text'),
    muted: read('--c-muted'),
    border: read('--c-border'),
    surface: read('--c-surface'),
  });
  const [c, setC] = useState(get);
  useEffect(() => {
    const o = new MutationObserver(() => setC(get()));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => o.disconnect();
  }, []);
  return c;
}

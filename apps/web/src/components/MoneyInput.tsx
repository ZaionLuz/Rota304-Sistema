import { useEffect, useState } from 'react';
import { parseBRL } from '@rota/shared';

/** Campo de valor em reais; trabalha em centavos. */
export function MoneyInput({
  value,
  onChange,
  ...rest
}: { value: number; onChange: (c: number) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const fmt = (c: number) => (c / 100).toFixed(2).replace('.', ',');
  const [text, setText] = useState(fmt(value));
  useEffect(() => {
    if (parseBRL(text) !== value) setText(fmt(value));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input
      inputMode="decimal"
      className="num"
      value={text}
      {...rest}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseBRL(e.target.value));
      }}
      onBlur={() => setText(fmt(parseBRL(text)))}
    />
  );
}

import { useEffect, useRef, type ReactNode } from 'react';
import { formatBRL } from '@rota/shared';
import { useToasts } from '../lib/toast';

export const Money = ({ v, className = '' }: { v: number; className?: string }) => (
  <span className={`num ${className}`}>{formatBRL(v)}</span>
);

export function Spinner({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-3 p-6 text-muted">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      {label}
    </div>
  );
}

export function Empty({ icon = '🛣️', title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 p-10 text-center text-muted">
      <span className="text-4xl" aria-hidden>
        {icon}
      </span>
      <p className="font-head text-lg text-text">{title}</p>
      {children}
    </div>
  );
}

export function PageHeader({ kicker, title, children }: { kicker?: string; title: string; children?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        {kicker && <p className="kicker">{kicker}</p>}
        <h1 className="font-display text-4xl leading-none tracking-wide md:text-5xl">{title}</h1>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </header>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={`card m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] overflow-hidden p-0 text-text backdrop:bg-brand-asphalt/80 ${wide ? 'max-w-4xl' : 'max-w-lg'}`}
    >
      {open && (
        <div className="flex max-h-[92dvh] flex-col">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <h2 className="font-head text-xl">{title}</h2>
            <button className="btn-ghost !min-h-[40px] !px-3" onClick={onClose} aria-label="Fechar">
              ✕
            </button>
          </div>
          <div className="overflow-y-auto p-5">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1">
      <span>{label}</span>
      {children}
      {hint && <span className="text-xs text-muted/80">{hint}</span>}
    </label>
  );
}

export function Toaster() {
  const items = useToasts((s) => s.items);
  const color = { success: 'border-success', error: 'border-danger', warning: 'border-warning', info: 'border-info' };
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-20 left-1/2 z-50 flex w-[min(92vw,420px)] -translate-x-1/2 flex-col gap-2 md:bottom-6"
    >
      {items.map((t) => (
        <div key={t.id} className={`card pointer-events-auto border-l-4 px-4 py-3 text-sm ${color[t.kind]}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function Logo({ size = 40 }: { size?: number }) {
  return <img src="/logo.jpg" alt="Rota 304" width={size} height={size} className="rounded-full border-2 border-primary object-cover" />;
}

export function Tabs<T extends string | number>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: ReactNode }[];
}) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto rounded-lg bg-surface p-1">
      {items.map((i) => (
        <button
          key={i.value}
          role="tab"
          aria-selected={value === i.value}
          onClick={() => onChange(i.value)}
          className={`btn whitespace-nowrap ${value === i.value ? 'bg-primary text-on-primary' : 'text-muted hover:text-text'}`}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}

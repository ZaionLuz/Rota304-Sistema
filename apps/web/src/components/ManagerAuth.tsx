import { useState } from 'react';
import { create } from 'zustand';
import { Field, Modal } from './ui';

export interface ManagerCredentials {
  username: string;
  password: string;
}
interface S {
  open: boolean;
  reason: string;
  resolve?: (c: ManagerCredentials | null) => void;
}
const useMA = create<S>(() => ({ open: false, reason: '' }));

/** Pede usuário/senha de gerente; resolve null se cancelar. */
export const requestManagerAuth = (reason: string) =>
  new Promise<ManagerCredentials | null>((resolve) => useMA.setState({ open: true, reason, resolve }));

export function ManagerAuthHost() {
  const { open, reason, resolve } = useMA();
  const [username, setU] = useState('gerente');
  const [password, setP] = useState('');
  const done = (v: ManagerCredentials | null) => {
    resolve?.(v);
    setP('');
    useMA.setState({ open: false, resolve: undefined });
  };
  return (
    <Modal
      open={open}
      onClose={() => done(null)}
      title="🔒 Autorização do gerente"
      footer={
        <>
          <button className="btn-ghost" onClick={() => done(null)}>
            Cancelar
          </button>
          <button className="btn-primary" form="ma-form" type="submit">
            Autorizar
          </button>
        </>
      }
    >
      <form
        id="ma-form"
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          done({ username, password });
        }}
      >
        <p className="text-muted">{reason}</p>
        <Field label="Usuário do gerente">
          <input value={username} onChange={(e) => setU(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Senha">
          <input type="password" value={password} onChange={(e) => setP(e.target.value)} autoFocus />
        </Field>
      </form>
    </Modal>
  );
}

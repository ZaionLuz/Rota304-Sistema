/* Token simples para o modo demo (não é seguro, mas aqui tudo roda no aparelho do visitante). */
const enc = (o: unknown) => btoa(unescape(encodeURIComponent(JSON.stringify(o))));
const dec = (s: string) => JSON.parse(decodeURIComponent(escape(atob(s))));
export default {
  sign: (payload: object, _secret: string, opts: { expiresIn?: string } = {}) => {
    const h = Number(String(opts.expiresIn ?? '14h').replace('h', '')) || 14;
    return 'demo.' + enc({ ...payload, exp: Date.now() + h * 3600e3 });
  },
  verify: (token: string) => {
    const p = dec(token.replace(/^demo\./, ''));
    if (!p.exp || p.exp < Date.now()) throw new Error('expirado');
    return p;
  },
};

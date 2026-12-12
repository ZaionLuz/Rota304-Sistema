/* PDF não roda no modo demo: responde com uma mensagem (o CSV continua funcionando). */
export default class PDFDocument {
  private res: any;
  constructor() {
    return new Proxy(this, {
      get: (t: any, k: string) => (k in t ? t[k] : () => t.proxy),
    });
  }
  get proxy() { return this; }
  pipe(res: any) { this.res = res; return this; }
  end() { this.res?.setHeader('Content-Type', 'application/json'); this.res?.status(400).json({ error: 'O PDF não está disponível no modo demo. Use a exportação em CSV.' }); }
}

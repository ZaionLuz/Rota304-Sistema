/**
 * Estrutura preparada para NFC-e (modelo 65). Nenhuma integração ativa.
 * Para integrar: implemente `FiscalProvider` (ex.: SEFAZ direto, Focus NFe, eNotas, PlugNotas)
 * e registre em `setFiscalProvider`. O fechamento de conta já cria o registro FiscalDocument
 * com status PENDENTE quando um provedor estiver configurado.
 */
export interface FiscalItem {
  code: string;
  description: string;
  ncm?: string;
  cfop?: string;
  qty: number;
  unitPrice: number;
  total: number;
}
export interface FiscalPayload {
  orderId: number;
  items: FiscalItem[];
  discount: number;
  service: number;
  total: number;
  payments: { method: string; amount: number }[];
  customerDoc?: string;
}
export interface FiscalResult {
  status: 'AUTORIZADA' | 'REJEITADA';
  number?: number;
  accessKey?: string;
  xml?: string;
  message?: string;
}
export interface FiscalProvider {
  emit(p: FiscalPayload): Promise<FiscalResult>;
  cancel(accessKey: string, reason: string): Promise<FiscalResult>;
}

let provider: FiscalProvider | null = null;
export const setFiscalProvider = (p: FiscalProvider | null) => {
  provider = p;
};
export const fiscalEnabled = () => provider !== null;
export const getFiscalProvider = () => provider;

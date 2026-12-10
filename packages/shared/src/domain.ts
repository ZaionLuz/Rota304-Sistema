export const ROLES = ['GARCOM', 'CAIXA', 'COZINHA', 'GERENTE', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = {
  GARCOM: 'Garçom',
  CAIXA: 'Caixa',
  COZINHA: 'Cozinha/Bar',
  GERENTE: 'Gerente',
  ADMIN: 'Administrador',
};

export const PERMISSIONS = {
  'mesas.ver': ['GARCOM', 'CAIXA', 'GERENTE', 'ADMIN'],
  'mesas.editarLayout': ['GERENTE', 'ADMIN'],
  'comandas.lancar': ['GARCOM', 'CAIXA', 'GERENTE', 'ADMIN'],
  'comandas.fechar': ['CAIXA', 'GERENTE', 'ADMIN'],
  'cardapio.ver': ['GARCOM', 'CAIXA', 'COZINHA', 'GERENTE', 'ADMIN'],
  'cardapio.editar': ['GERENTE', 'ADMIN'],
  'cozinha.ver': ['COZINHA', 'GERENTE', 'ADMIN'],
  'caixa.operar': ['CAIXA', 'GERENTE', 'ADMIN'],
  'reservas.gerir': ['GARCOM', 'CAIXA', 'GERENTE', 'ADMIN'],
  'relatorios.ver': ['GERENTE', 'ADMIN'],
  'admin.gerir': ['ADMIN'],
  'auditoria.ver': ['GERENTE', 'ADMIN'],
  /** pode autorizar ações sensíveis com a própria senha */
  'acoes.autorizar': ['GERENTE', 'ADMIN'],
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof PERMISSIONS;
export const can = (role: Role | undefined, p: Permission) => !!role && (PERMISSIONS[p] as readonly Role[]).includes(role);

export const ORDER_TYPES = ['MESA', 'BALCAO', 'RETIRADA', 'DELIVERY'] as const;
export type OrderType = (typeof ORDER_TYPES)[number];
export const ORDER_TYPE_LABEL: Record<OrderType, string> = {
  MESA: 'Mesa',
  BALCAO: 'Balcão',
  RETIRADA: 'Retirada',
  DELIVERY: 'Delivery',
};

export const PAYMENT_METHODS = ['DINHEIRO', 'PIX', 'CREDITO', 'DEBITO', 'VR'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  DINHEIRO: 'Dinheiro',
  PIX: 'PIX',
  CREDITO: 'Crédito',
  DEBITO: 'Débito',
  VR: 'Vale-refeição',
};

export const TICKET_STATUS = ['NEW', 'PREPARING', 'READY', 'DELIVERED'] as const;
export type TicketStatus = (typeof TICKET_STATUS)[number];
export const TICKET_LABEL: Record<TicketStatus, string> = {
  NEW: 'Novo',
  PREPARING: 'Em preparo',
  READY: 'Pronto',
  DELIVERED: 'Entregue',
};

export const TABLE_STATUS = ['LIVRE', 'OCUPADA', 'AGUARDANDO', 'PRONTO', 'CONTA', 'RESERVADA'] as const;
export type TableStatus = (typeof TABLE_STATUS)[number];
export const TABLE_STATUS_LABEL: Record<TableStatus, string> = {
  LIVRE: 'Livre',
  OCUPADA: 'Ocupada',
  AGUARDANDO: 'Aguardando pedido',
  PRONTO: 'Pedido pronto',
  CONTA: 'Pedindo a conta',
  RESERVADA: 'Reservada',
};

export interface VariantGroup {
  name: string;
  choices: { name: string; priceDelta: number }[];
}
export interface Addon {
  name: string;
  price: number;
}
export interface ItemOption {
  label: string;
  priceDelta: number;
}

export interface RestaurantSettings {
  name: string;
  serviceRate: number; // basis points
  couvert: number; // centavos por pessoa
  couvertEnabled: boolean;
  delayMinutes: number; // alerta de atraso KDS
  reservationToleranceMinutes: number;
  pixKey: string;
  city: string;
  cnpj: string;
  address: string;
  printers: { name: string; sectorId?: number; kind: 'conta' | 'producao' }[];
}
export const DEFAULT_SETTINGS: RestaurantSettings = {
  name: 'Rota 304',
  serviceRate: 1000,
  couvert: 0,
  couvertEnabled: false,
  delayMinutes: 20,
  reservationToleranceMinutes: 15,
  pixKey: '',
  city: 'ARACATI',
  cnpj: '',
  address: 'BR-304, KM 58 — Sítio Croatá, Aracati/CE',
  printers: [],
};

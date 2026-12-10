import { z } from 'zod';
import { ORDER_TYPES, PAYMENT_METHODS, ROLES, TICKET_STATUS } from './domain';

const cents = z.number().int().min(0, 'Valor não pode ser negativo');
const id = z.number().int().positive();

export const loginPinSchema = z.object({ userId: id, pin: z.string().regex(/^\d{4,6}$/, 'PIN deve ter 4 a 6 dígitos') });
export const loginPasswordSchema = z.object({
  username: z.string().min(1, 'Informe o usuário'),
  password: z.string().min(1, 'Informe a senha'),
});
/** Autorização de gerente para ações sensíveis */
export const managerAuthSchema = z.object({ username: z.string().min(1), password: z.string().min(1) });

export const userSchema = z.object({
  name: z.string().trim().min(2, 'Nome muito curto'),
  role: z.enum(ROLES),
  username: z.string().trim().min(3).optional().nullable(),
  password: z.string().min(6, 'Senha com no mínimo 6 caracteres').optional().nullable(),
  pin: z
    .string()
    .regex(/^\d{4,6}$/, 'PIN deve ter 4 a 6 dígitos')
    .optional()
    .nullable(),
  active: z.boolean().optional(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2),
  icon: z.string().default('🍽️'),
  order: z.number().int().default(0),
});
export const productSchema = z.object({
  name: z.string().trim().min(2, 'Nome muito curto'),
  description: z.string().default(''),
  price: cents,
  photoUrl: z.string().nullable().optional(),
  categoryId: id,
  sectorId: id,
  active: z.boolean().default(true),
  featured: z.boolean().default(false),
  trackStock: z.boolean().default(false),
  stock: z.number().int().default(0),
  minStock: z.number().int().default(0),
  recipe: z.string().default(''),
  variants: z
    .array(
      z.object({ name: z.string().min(1), choices: z.array(z.object({ name: z.string().min(1), priceDelta: z.number().int() })).min(1) }),
    )
    .default([]),
  addons: z.array(z.object({ name: z.string().min(1), price: cents })).default([]),
});

export const tableSchema = z.object({
  number: z.number().int().positive(),
  areaId: id,
  shape: z.enum(['round', 'square', 'rect']),
  x: z.number().int(),
  y: z.number().int(),
  seats: z.number().int().min(1).max(30),
});

export const openOrderSchema = z
  .object({
    type: z.enum(ORDER_TYPES),
    tableId: id.optional().nullable(),
    customerName: z.string().trim().max(80).optional().nullable(),
    people: z.number().int().min(1).max(50).default(1),
  })
  .refine((o) => o.type !== 'MESA' || o.tableId, { message: 'Selecione a mesa' })
  .refine((o) => o.type === 'MESA' || (o.customerName && o.customerName.length > 0), { message: 'Informe o nome do cliente' });

export const addItemSchema = z.object({
  productId: id,
  qty: z.number().int().min(1).max(99),
  notes: z.string().max(200).default(''),
  variants: z.record(z.string(), z.string()).default({}), // grupo -> escolha
  addons: z.array(z.string()).default([]),
});

export const cancelItemSchema = z.object({ reason: z.string().trim().min(3, 'Informe o motivo'), auth: managerAuthSchema });
export const ticketStatusSchema = z.object({ status: z.enum(TICKET_STATUS) });

export const closeOrderSchema = z.object({
  serviceRate: z.number().int().min(0).max(3000),
  discountType: z.enum(['VALUE', 'PERCENT']).nullable().optional(),
  discountValue: z.number().int().min(0).default(0),
  couvert: cents.default(0),
  payments: z
    .array(z.object({ method: z.enum(PAYMENT_METHODS), amount: z.number().int().positive(), received: cents.optional() }))
    .min(1, 'Informe ao menos um pagamento'),
  auth: managerAuthSchema.optional(),
});

export const cashOpenSchema = z.object({ openingAmount: cents });
export const cashMoveSchema = z.object({
  type: z.enum(['SANGRIA', 'SUPRIMENTO']),
  amount: z.number().int().positive(),
  reason: z.string().trim().min(3, 'Informe o motivo'),
});
export const cashCloseSchema = z.object({ counted: z.record(z.enum(PAYMENT_METHODS), cents), notes: z.string().default('') });

export const reservationSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome'),
  phone: z.string().trim().min(8, 'Telefone inválido'),
  people: z.number().int().min(1).max(50),
  date: z.string().refine((d) => !Number.isNaN(Date.parse(d)), 'Data inválida'),
  tableId: id.nullable().optional(),
  notes: z.string().default(''),
});

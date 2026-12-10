import type { Addon, VariantGroup } from '@rota/shared';
export interface Category { id: number; name: string; icon: string; order: number }
export interface Sector { id: number; name: string; icon: string; printer?: string | null }
export interface Product {
  id: number; name: string; description: string; price: number; photoUrl?: string | null; categoryId: number; sectorId: number;
  active: boolean; featured: boolean; trackStock: boolean; stock: number; minStock: number; recipe: string;
  variants: VariantGroup[]; addons: Addon[]; lowStock: boolean;
}
export interface Menu { categories: Category[]; products: Product[]; sectors: Sector[] }

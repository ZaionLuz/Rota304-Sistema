import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { useLiveInvalidate } from './socket';
import type { Menu } from './types';

export function useMenu() {
  useLiveInvalidate(['menu'], [['menu']]);
  return useQuery({ queryKey: ['menu'], queryFn: () => api.get<Menu>('/menu') });
}

import type { Area, Order, TableInfo } from './types';
export function useTables() {
  useLiveInvalidate(['tables'], [['tables']]);
  return useQuery({
    queryKey: ['tables'],
    queryFn: () => api.get<{ areas: Area[]; tables: TableInfo[] }>('/tables'),
    refetchInterval: 60_000,
  });
}
export function useOpenOrders() {
  useLiveInvalidate(['orders'], [['orders']]);
  return useQuery({ queryKey: ['orders'], queryFn: () => api.get<Order[]>('/orders') });
}
export function useWaiters() {
  return useQuery({ queryKey: ['waiters'], queryFn: () => api.get<{ id: number; name: string }[]>('/auth/waiters'), staleTime: 300_000 });
}

import type { RestaurantSettings } from '@rota/shared';
export function useSettings() {
  useLiveInvalidate(['settings'], [['settings']]);
  return useQuery({ queryKey: ['settings'], queryFn: () => api.get<RestaurantSettings>('/settings'), staleTime: 60_000 });
}

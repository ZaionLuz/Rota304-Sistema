import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { useLiveInvalidate } from './socket';
import type { Menu } from './types';

export function useMenu() {
  useLiveInvalidate(['menu'], [['menu']]);
  return useQuery({ queryKey: ['menu'], queryFn: () => api.get<Menu>('/menu') });
}

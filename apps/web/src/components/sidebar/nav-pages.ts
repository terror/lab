import { pages } from '@/lib/pages';
import { SquarePen } from 'lucide-react';

export const navPages = [
  { icon: SquarePen, title: 'New chat', to: '/' },
  ...Object.values(pages),
] as const;

export const listedPages = navPages.filter(({ to }) => to !== '/projects');

export type NavPath = (typeof navPages)[number]['to'];

export const pageOptions = { exact: true, includeSearch: false };

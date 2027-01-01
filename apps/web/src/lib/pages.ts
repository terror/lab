import type { RegisteredRouter } from '@tanstack/react-router';
import { Clock, Folder, LibraryBig, type LucideIcon } from 'lucide-react';

type StaticPath = Exclude<
  keyof RegisteredRouter['routesByPath'],
  | ''
  | '/'
  | '/ask'
  | '/changelog'
  | '/connect'
  | '/desktop'
  | '/set-password'
  | '/settings'
  | '/terminal'
  | '/welcome'
  | `${string}$${string}`
>;

export const pages = {
  '/scheduled': {
    icon: Clock,
    title: 'Scheduled',
    to: '/scheduled',
  },
  '/library': {
    icon: LibraryBig,
    title: 'Library',
    to: '/library',
  },
  '/projects': {
    icon: Folder,
    title: 'Projects',
    to: '/projects',
  },
} as const satisfies {
  [Path in StaticPath]: {
    icon: LucideIcon;
    title: string;
    to: Path;
  };
};

export type PagePath = keyof typeof pages;

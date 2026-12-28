import { pageTitles } from '@lab/client/pages';
import type { RegisteredRouter } from '@tanstack/react-router';
import { Clock, Folder, LibraryBig, type LucideIcon } from 'lucide-react';

type StaticPath = Exclude<
  keyof RegisteredRouter['routesByPath'],
  '' | '/' | '/connect' | '/desktop' | '/settings' | `${string}$${string}`
>;

export const pages = {
  '/scheduled': {
    icon: Clock,
    title: pageTitles['/scheduled'],
    to: '/scheduled',
  },
  '/library': {
    icon: LibraryBig,
    title: pageTitles['/library'],
    to: '/library',
  },
  '/projects': {
    icon: Folder,
    title: pageTitles['/projects'],
    to: '/projects',
  },
} as const satisfies {
  [Path in StaticPath | keyof typeof pageTitles]: {
    icon: LucideIcon;
    title: string;
    to: Path;
  };
};

export type PagePath = keyof typeof pages;

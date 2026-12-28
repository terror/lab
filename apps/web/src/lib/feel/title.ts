import { markShapes } from '@/components/shared/lab-mark';
import { useEffect } from 'react';

import { useAway } from './away';
import { useMoment } from './moment';
import { SIDE, sigil } from './sigil';

const signals = {
  done: { color: '#f1be58', prefix: 'Done · ' },
  failed: { color: '#f09082', prefix: 'Didn’t finish · ' },
  message: { color: '#f1be58', prefix: 'New message · ' },
  needsYou: { color: '#f09082', prefix: 'Needs you · ' },
};

type Signal = keyof typeof signals;

const ICON = '/favicon.svg';

function arrived({
  finished,
  messages,
  needsYou,
  waiting,
}: NonNullable<ReturnType<typeof useAway>>): Signal | undefined {
  if (needsYou.length > 0) {
    return 'needsYou';
  }

  if (finished.some(({ failure }) => failure)) {
    return 'failed';
  }

  if (finished.length > 0) {
    return 'done';
  }

  if (messages.length > 0) {
    return 'message';
  }

  return waiting ? 'needsYou' : undefined;
}

const mark = `<path d="${markShapes.coral}" fill="#f09082"/><path d="${markShapes.blue}" fill="#4d9abf"/><path d="${markShapes.yellow}" fill="#f1be58"/>`;

const CELL = 6;

function face(seed: AppSeed | undefined) {
  if (!seed) {
    return mark;
  }

  const cells = sigil(seed)
    .flat()
    .map(
      (cell) =>
        `<rect x="${1 + (cell % SIDE) * CELL}" y="${1 + Math.floor(cell / SIDE) * CELL}" width="${CELL}" height="${CELL}"/>`
    )
    .join('');

  return `<style>.s{fill:#0a0a0a}@media (prefers-color-scheme:dark){.s{fill:#fafafa}}</style><g class="s">${cells}</g>`;
}

function icon(seed: AppSeed | undefined, color: string | undefined) {
  const open = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">';

  if (!color) {
    return `data:image/svg+xml,${encodeURIComponent(`${open}${face(seed)}</svg>`)}`;
  }

  const svg = `${open}<mask id="m"><rect width="32" height="32" fill="#fff"/><rect x="18" width="14" height="14"/></mask><g mask="url(#m)">${face(seed)}</g><rect x="20" width="12" height="12" fill="${color}"/></svg>`;

  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function useTabSignal() {
  const allowed = useMoment('tab.signal').on;
  const away = useAway();

  return allowed && away && arrived(away);
}

type AppSeed = `app:${string}:${string}`;

export function useDocumentTitle(title: string, seed?: AppSeed) {
  const signal = useTabSignal();

  const shown = signal ? signals[signal].prefix + title : title;

  useEffect(() => {
    document.title = shown;

    return () => {
      document.title = 'Lab';
    };
  }, [shown]);

  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel=icon]');

    if (!link || (!signal && !seed)) {
      return undefined;
    }

    link.href = icon(seed, signal ? signals[signal].color : undefined);

    return () => {
      link.href = ICON;
    };
  }, [seed, signal]);
}

import { keepStored } from '@/lib/storage';
import { defaultPreferences } from '@lab/protocol/preferences';
import { expect, test, vi } from 'vitest';

import { loadMarkdown } from './load-markdown';
import { loadWords } from './load-words';
import { preloadMarkdown } from './preload';

vi.mock('./load-markdown', { spy: true });
vi.mock('./load-words', { spy: true });

test('only the renderer that is turned on loads ahead of time', async () => {
  await preloadMarkdown();

  expect(loadMarkdown).toHaveBeenCalledOnce();
  expect(loadWords).not.toHaveBeenCalled();

  keepStored('preferences', { ...defaultPreferences, flags: { words: true } });

  await preloadMarkdown();

  expect(loadMarkdown).toHaveBeenCalledOnce();
  expect(loadWords).toHaveBeenCalledOnce();
});

import { lastFlag } from '@/lib/data/flags';

import { loadMarkdown } from './load-markdown';
import { loadWords } from './load-words';

export async function preloadMarkdown() {
  await (lastFlag('words') ? loadWords() : loadMarkdown());
}

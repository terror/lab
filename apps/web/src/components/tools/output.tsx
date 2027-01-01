import { ScrollText } from 'lucide-react';

import { readRange, text } from './format';
import { PreviewPassage } from './previews';
import type { ToolRenderers } from './types';

export const outputRenderers = {
  tool_output_read: {
    icon: ScrollText,
    preview: ({ output }) => {
      const passage = text(output)?.slice(0, 600);

      return passage ? <PreviewPassage>{passage}</PreviewPassage> : undefined;
    },
    summary: ({ details }) => readRange(details),
    title: {
      done: 'Read more of a result',
      running: 'Reading more of a result',
    },
    work: 'thinking',
  },
} satisfies Partial<ToolRenderers>;

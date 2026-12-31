import { chatSorts } from '@/lib/data/chats';
import { fonts, themes } from '@/lib/feel/appearance';
import type { Setting } from '@lab/protocol/preferences';
import { SlidersHorizontal } from 'lucide-react';

import { text } from './format';
import { PreviewList } from './previews';
import type { ToolRenderers } from './types';

function labelOf(
  options: readonly { label: string; value: string }[],
  value: unknown
) {
  return (
    options.find((option) => option.value === value)?.label ?? text(value) ?? ''
  );
}

const labels = {
  chatSort: (value) => ['Sort chats by', labelOf(chatSorts, value)],
  codeFont: (value) => ['Code font', labelOf(fonts.codeFont, value)],
  font: (value) => ['Font', labelOf(fonts.font, value)],
  fontSize: (value) => ['Font size', `${Number(value)} px`],
  lineNumbers: (value) => ['Code line numbers', value ? 'On' : 'Off'],
  theme: (value) => ['Theme', labelOf(themes, value)],
} satisfies Record<Setting, (value: unknown) => [string, string]>;

function isPreference(key: string): key is Setting {
  return key in labels;
}

export const preferencesRenderers = {
  preferences_update: {
    icon: SlidersHorizontal,
    preview: ({ details }) => {
      if (!details) {
        return undefined;
      }

      return (
        <PreviewList
          items={Object.entries(details.change).flatMap(([key, value]) => {
            if (!isPreference(key)) {
              return [];
            }

            const [name, shown] = labels[key](value);

            return [{ key, label: name, meta: shown }];
          })}
        />
      );
    },
    title: ({ active }) =>
      active ? 'Changing your settings' : 'Changed your settings',
    work: 'thinking',
  },
} satisfies Partial<ToolRenderers>;

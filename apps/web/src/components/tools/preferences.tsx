import type { Setting } from '@lab/server/schemas';
import { SlidersHorizontal } from 'lucide-react';

import { text } from './format';
import { PreviewList } from './previews';
import type { ToolRenderers } from './types';

const labels = {
  chatSort: (value) => ['Sort chats by', text(value) ?? ''],
  codeFont: (value) => ['Code font', text(value) ?? ''],
  font: (value) => ['Font', text(value) ?? ''],
  fontSize: (value) => ['Font size', `${Number(value)} px`],
  lineNumbers: (value) => ['Code line numbers', value ? 'On' : 'Off'],
  theme: (value) => ['Theme', text(value) ?? ''],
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
  },
} satisfies Partial<ToolRenderers>;

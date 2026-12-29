import '@/index.css';
import { Command, CommandList } from '@/components/ui/command';
import { Folder } from 'lucide-react';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { ResultRow } from './result-group';

test('a long project name leaves room for the title', async () => {
  const screen = await render(
    <div style={{ width: 300 }}>
      <Command>
        <CommandList>
          <ResultRow
            row={{
              chip: 'foo '.repeat(20),
              icon: Folder,
              key: 'bar',
              onSelect: vi.fn(),
              title: 'baz '.repeat(20),
            }}
          />
        </CommandList>
      </Command>
    </div>
  );

  const width = (text: RegExp) =>
    screen.getByText(text).element().getBoundingClientRect().width;

  expect(width(/^baz/)).toBeGreaterThan(50);
});

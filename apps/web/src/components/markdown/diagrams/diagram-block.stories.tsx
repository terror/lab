import { expect, waitFor } from 'storybook/test';

import preview from '../../../../.storybook/preview';
import { themes } from '../../../../.storybook/themes';
import { DiagramBlock } from './diagram-block';

const meta = preview.meta({
  args: { isIncomplete: false, language: 'mermaid' },
  component: DiagramBlock,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: '100%', width: '42rem' }}>
        <Story />
      </div>
    ),
    themes,
  ],
  parameters: {
    docs: {
      description: {
        component:
          'A Mermaid diagram in a reply. It starts fitted to the card. Pinch, or hold Command and scroll, to zoom around the pointer, drag to move, and double-click to fit it again. A plain scroll moves the chat, and moves the diagram in full screen.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Patterns/Diagram',
});

async function drawn({ canvasElement }: { canvasElement: HTMLElement }) {
  await waitFor(
    () =>
      expect(
        canvasElement.querySelector('[data-slot=pan-zoom-content] svg')
      ).not.toBeNull(),
    { timeout: 15_000 }
  );
}

export const Flowchart = meta.story({
  args: {
    code: `flowchart LR
  subgraph platform[Platform]
    sandbox[Sandbox] --- session[Session log]
  end
  subgraph loop[Inner loop]
    generate[Generate: spec, plan, code] --> verify{Verify}
    verify -->|passes| merge[Merge queue]
    verify -->|fails| generate
  end
  session --> generate
  merge --> done([Shipped])`,
  },
  play: drawn,
});

export const Sequence = meta.story({
  args: {
    code: `sequenceDiagram
  participant You
  participant Lab
  You->>Lab: Ask a question
  Lab-->>You: Answer
  Note over You,Lab: Repeat`,
  },
  play: drawn,
});

export const Drawing = meta.story({
  args: { code: 'flowchart', isIncomplete: true },
});

export const Broken = meta.story({
  args: { code: 'flowchart LR\n  foo -->' },
});

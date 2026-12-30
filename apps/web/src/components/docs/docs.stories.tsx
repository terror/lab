import preview from '../../../.storybook/preview';
import { Docs } from './docs';

const meta = preview.meta({
  args: { path: '' },
  component: Docs,
  parameters: { layout: 'fullscreen' },
  title: 'Patterns/Documentation',
});

export const Contents = meta.story();

export const Article = meta.story({
  args: { path: 'start/local-models' },
  globals: { theme: 'dark' },
});

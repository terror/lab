import preview from '../../../.storybook/preview';
import { Changelog } from './changelog';

const meta = preview.meta({
  component: Changelog,
  parameters: { layout: 'fullscreen' },
  title: 'Patterns/Changelog',
});

export const Light = meta.story();

export const Dark = meta.story({ globals: { theme: 'dark' } });

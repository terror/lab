import { ErrorMessage } from '@/components/shared/error-message';
import { fn } from 'storybook/test';

import preview from '../../../.storybook/preview';
import { Landing } from './landing';

const meta = preview.meta({
  args: { busy: false, children: null, onSignIn: fn() },
  component: Landing,
  parameters: { layout: 'fullscreen' },
  title: 'Patterns/Landing',
});

export const Light = meta.story();

export const Dark = meta.story({
  args: {
    children: <ErrorMessage>Couldn’t sign in. Try again.</ErrorMessage>,
  },
  globals: { theme: 'dark' },
});

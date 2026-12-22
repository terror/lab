import preview from '../../../.storybook/preview';
import { CompactLoadError, LoadError } from './load-error';

const meta = preview.meta({
  args: { onRetry: () => Promise.resolve(), subject: 'your library' },
  component: LoadError,
  parameters: {
    docs: {
      description: {
        component:
          'What to show when something fails to load. It says what is missing and always offers Retry. Use the compact one in the sidebar and other narrow lists.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Components/Status/Load error',
});

export const Default = meta.story();

export const Compact = meta.story({
  args: { subject: 'projects' },
  render: (args) => (
    <div className='w-60 rounded-card bg-sidebar p-3'>
      <CompactLoadError {...args} />
    </div>
  ),
});

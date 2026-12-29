import preview from '../../../.storybook/preview';
import { ConfirmDialog } from './confirm-dialog';

const meta = preview.meta({
  args: {
    onConfirm: () => undefined,
    onOpenChange: () => undefined,
    open: true,
  },
  component: ConfirmDialog,
  parameters: {
    docs: {
      description: {
        component:
          'Asks before something Lab can’t undo. The title is a question that names the thing, and the button repeats its verb. Use the default variant when nothing is lost. When Lab can bring it back, skip this and offer Undo.',
      },
    },
  },
  title: 'Components/Surfaces/Confirm dialog',
});

export const Destructive = meta.story({
  args: {
    action: 'Delete',
    description: 'It won’t run again. This can’t be undone.',
    title: 'Delete Morning brief?',
  },
});

export const Default = meta.story({
  args: {
    action: 'Stop asking',
    description:
      'Lab will use the tools Linear marks as read-only without asking you first, including new ones.',
    title: 'Stop asking before Linear’s read-only tools?',
    variant: 'default',
  },
});

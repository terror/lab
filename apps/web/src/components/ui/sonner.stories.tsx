import { undoToast } from '@/lib/feel/notify';
import { useEffect } from 'react';
import { toast } from 'sonner';

import preview from '../../../.storybook/preview';
import { Toaster } from './sonner';

const meta = preview.meta({
  component: Toaster,
  parameters: {
    docs: {
      description: {
        component:
          'Says that something happened, in one short sentence with a period. Offer Undo when Lab can bring it back. Never put an error here that has a place on the page.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Components/Surfaces/Toast',
});

function Demo({ show }: { show: () => unknown }) {
  useEffect(() => {
    show();

    return () => {
      toast.dismiss();
    };
  }, [show]);

  return <Toaster />;
}

export const Undo = meta.story({
  render: () => (
    <Demo show={() => undoToast('Chat moved to Trash.', () => undefined)} />
  ),
});

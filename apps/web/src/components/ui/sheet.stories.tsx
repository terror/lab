import preview from '../../../.storybook/preview';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from './sheet';

const meta = preview.meta({
  component: Sheet,
  parameters: {
    docs: {
      description: {
        component:
          'A panel that slides in from an edge. Lab uses it for the menu on a phone. On a wide screen, prefer a pane beside the page.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Components/Surfaces/Sheet',
});

export const Left = meta.story({
  render: () => (
    <Sheet defaultOpen>
      <SheetContent side='left'>
        <SheetHeader>
          <SheetTitle>Menu</SheetTitle>
          <SheetDescription>Your chats and account</SheetDescription>
        </SheetHeader>
      </SheetContent>
    </Sheet>
  ),
});

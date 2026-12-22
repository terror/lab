import preview from '../../../.storybook/preview';
import { Button } from './button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './dialog';
import { Field, FieldLabel } from './field';
import { Input } from './input';

const meta = preview.meta({
  component: Dialog,
  parameters: {
    docs: {
      description: {
        component:
          'For a short form that interrupts the page. The title repeats the button that opened it, and the last button repeats the title’s verb. To ask before something permanent, use Confirm dialog instead.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Components/Surfaces/Dialog',
});

export const Form = meta.story({
  render: () => (
    <Dialog defaultOpen>
      <DialogContent className='sm:max-w-md'>
        <div className='flex flex-col gap-6'>
          <DialogHeader>
            <DialogTitle>New project</DialogTitle>
            <DialogDescription>
              Chats in a project share its instructions.
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor='project-name'>Name</FieldLabel>
            <Input id='project-name' />
          </Field>
          <DialogFooter>
            <Button variant='ghost'>Cancel</Button>
            <Button>Create</Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  ),
});

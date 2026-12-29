import { Button } from '@/components/ui/button';
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { ReactNode, SubmitEvent } from 'react';

export function DialogForm({
  action,
  aside,
  cancel = 'Cancel',
  children,
  description,
  label,
  onCancel,
  onSubmit,
  ready,
  title,
}: {
  action: string;
  aside?: ReactNode;
  cancel?: string;
  children: ReactNode;
  description: string;
  label?: string;
  onCancel: () => void;
  onSubmit: () => void;
  ready: boolean;
  title: string;
}) {
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <form aria-label={label} className='flex flex-col gap-6' onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      {children}
      <DialogFooter className='sticky -bottom-5 -mx-5 -my-3 bg-popover px-5 py-3'>
        {aside && <div className='mr-auto'>{aside}</div>}
        <Button onClick={onCancel} type='button' variant='ghost'>
          {cancel}
        </Button>
        <Button disabled={!ready} type='submit'>
          {action}
        </Button>
      </DialogFooter>
    </form>
  );
}

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { type ReactNode, useRef } from 'react';

export function ConfirmDialog({
  action,
  children,
  description,
  onConfirm,
  onOpenChange,
  open,
  title,
  variant = 'destructive',
}: {
  action: string;
  children?: ReactNode;
  description: string;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  title: string;
  variant?: 'default' | 'destructive';
}) {
  const cancel = useRef<HTMLButtonElement>(null);

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent
        className='max-w-xs sm:max-w-xs'
        data-slot='confirm-dialog'
        onInteractOutside={(event) => event.preventDefault()}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          cancel.current?.focus({ preventScroll: true });
        }}
        role='alertdialog'
        showCloseButton={false}
      >
        <DialogHeader className='gap-1.5'>
          <DialogTitle className='leading-normal wrap-anywhere'>
            {title}
          </DialogTitle>
          <DialogDescription className='text-balance wrap-anywhere md:text-pretty'>
            {description}
          </DialogDescription>
        </DialogHeader>
        {children}
        <DialogFooter>
          <DialogClose asChild>
            <Button ref={cancel} variant='outline'>
              Cancel
            </Button>
          </DialogClose>
          <DialogClose asChild>
            <Button onClick={onConfirm} variant={variant}>
              {action}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

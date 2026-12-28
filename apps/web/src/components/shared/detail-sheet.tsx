import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { usePhone } from '@/lib/media';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export function DetailSheet({
  children,
  className,
  description,
  onOpenChange,
  open,
  title,
}: {
  children: ReactNode;
  className?: string;
  description: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  title: string;
}) {
  const phone = usePhone();

  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className={cn(
          'gap-0 overflow-y-auto',
          phone && 'max-h-4/5 rounded-t-dialog',
          className
        )}
        side={phone ? 'bottom' : 'right'}
      >
        <SheetHeader className='pr-12'>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <div className='flex flex-col gap-4 px-4 pb-4'>{children}</div>
      </SheetContent>
    </Sheet>
  );
}

import { Bubble, BubbleContent } from '@/components/ui/bubble';
import { Card } from '@/components/ui/card';
import type { ReactNode } from 'react';

export function Example({
  children,
  request,
}: {
  children: ReactNode;
  request: string;
}) {
  return (
    <div className='flex flex-col gap-5'>
      <Bubble align='end'>
        <BubbleContent className='text-base/6'>{request}</BubbleContent>
      </Bubble>
      <Card className='gap-1' variant='inset'>
        {children}
      </Card>
    </div>
  );
}

export function ExampleHeader({
  children,
  note,
  title,
}: {
  children?: ReactNode;
  note?: string;
  title: string;
}) {
  return (
    <div className='flex min-h-11 items-center justify-between gap-3'>
      <div className='min-w-0'>
        <h3 className='text-base font-medium'>{title}</h3>
        {note && <p className='text-sm text-muted-foreground'>{note}</p>}
      </div>
      {children}
    </div>
  );
}

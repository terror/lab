import { Button } from '@/components/ui/button';
import { SparkPanel } from '@/components/ui/spark-panel';
import { type MarkShape, StepMark } from '@/components/ui/step-mark';
import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';
import {
  type ComponentProps,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
} from 'react';

export function Shell({
  children,
  filled,
  label,
  leaving,
  onSkip,
}: {
  children: ReactNode;
  filled: readonly MarkShape[];
  label: string;
  leaving: boolean;
  onSkip: () => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);

  const openAtTop = useCallback((opened: HTMLElement | null) => {
    if (opened) {
      scroller.current?.scrollTo(0, 0);
    }
  }, []);

  return (
    <div
      ref={scroller}
      className='fill-visible flex view-screen flex-col overflow-y-auto bg-background pt-safe px-safe'
    >
      <header className='flex h-14 shrink-0 items-center justify-between pr-3 pl-5 lg:h-18 lg:pr-5 lg:pl-7'>
        <StepMark filled={filled} label={`Lab, ${label}`} />
        <Button
          className='h-11 px-3.5'
          disabled={leaving}
          onClick={onSkip}
          variant='quiet'
        >
          {leaving ? 'Opening Lab…' : 'Skip'}
        </Button>
      </header>
      <main
        key={label}
        ref={openAtTop}
        className='flex flex-1 justify-center px-5 pt-1 pb-safe-4 lg:items-center lg:px-14 lg:pt-0 lg:pb-14'
      >
        {children}
      </main>
    </div>
  );
}

export function Step({
  above,
  actions,
  children,
  lead,
  note,
  panel,
  panelFirst = false,
  title,
}: {
  above?: ReactNode;
  actions: ReactNode;
  children: ReactNode;
  lead: string;
  note?: string;
  panel: ReactNode;
  panelFirst?: boolean;
  title: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  return (
    <div className='flex w-full max-w-xl flex-col gap-3.5 lg:grid lg:max-w-280 lg:step-grid lg:gap-x-16 lg:gap-y-6'>
      <div className='flex flex-col gap-3 lg:col-start-1 lg:row-start-1'>
        {above}
        <h1
          ref={heading}
          className='text-3xl font-semibold tracking-tight text-balance outline-none lg:text-4xl/11'
          tabIndex={-1}
        >
          {title}
        </h1>
        <p className='text-sm/5.5 text-pretty text-muted-foreground lg:text-base/6.5'>
          {lead}
        </p>
      </div>
      <div
        className={cn(
          'lg:col-start-1 lg:row-start-2',
          panelFirst && 'max-lg:order-1'
        )}
      >
        {children}
      </div>
      <SparkPanel className='flex items-center justify-center p-3.5 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:min-h-140 lg:rounded-3xl lg:p-8'>
        {panel}
      </SparkPanel>
      <div
        className={cn(
          'flex flex-col gap-3.5 lg:col-start-1 lg:row-start-3 lg:self-end',
          panelFirst && 'max-lg:order-1'
        )}
      >
        <div className='flex gap-2'>{actions}</div>
        {note && <p className='text-xs/4.5 text-muted-foreground'>{note}</p>}
      </div>
    </div>
  );
}

export function PanelCard({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'relative flex w-full max-w-110 flex-col gap-3.5 rounded-2xl bg-card shadow-xl',
        className
      )}
      {...props}
    />
  );
}

export function Continue({
  children = 'Continue',
  ...props
}: Pick<ComponentProps<typeof Button>, 'children' | 'disabled' | 'onClick'>) {
  return (
    <Button className='h-12 px-5.5 max-lg:flex-1 lg:h-11' {...props}>
      {children}
    </Button>
  );
}

export function Facts({
  facts,
}: {
  facts: readonly { icon: LucideIcon; text: string; title: string }[];
}) {
  return (
    <ul className='mt-0.5 flex flex-col gap-3.5 lg:mt-2 lg:gap-4.5'>
      {facts.map(({ icon: Icon, text, title }) => (
        <li key={title} className='flex gap-3.5'>
          <Icon aria-hidden='true' className='mt-px size-5 shrink-0' />
          <div className='flex flex-col gap-0.5'>
            <span className='text-sm font-medium'>{title}</span>
            <span className='text-sm text-muted-foreground'>{text}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

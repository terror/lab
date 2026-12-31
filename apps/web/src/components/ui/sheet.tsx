import { Button } from '@/components/ui/button';
import { watchSwipe } from '@/lib/feel/swipe';
import { cn } from '@/lib/utils';
import { XIcon } from 'lucide-react';
import { Dialog as SheetPrimitive } from 'radix-ui';
import * as React from 'react';
import { flushSync } from 'react-dom';

import { useReturnFocus } from './return-focus';
import {
  type Side,
  pull,
  release,
  reset,
  sizeOf,
  watchSwipeAway,
} from './swipe-away';
import { keepOpenForToasts } from './toast-clicks';

const SheetContext = React.createContext<
  | {
      content: React.RefObject<HTMLDivElement | null>;
      onOpenChange?: (open: boolean) => void;
      overlay: React.RefObject<HTMLDivElement | null>;
    }
  | undefined
>(undefined);

function useSheet() {
  const sheet = React.useContext(SheetContext);

  if (!sheet) {
    throw new Error('Sheet parts must be inside a Sheet');
  }

  return sheet;
}

function Sheet({
  onOpenChange,
  open,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Root>) {
  const content = React.useRef<HTMLDivElement>(null);
  const overlay = React.useRef<HTMLDivElement>(null);

  const sheet = React.useMemo(
    () => ({ content, onOpenChange, overlay }),
    [onOpenChange]
  );

  React.useLayoutEffect(() => {
    if (open) {
      reset({ content, overlay });
    }
  }, [open]);

  return (
    <SheetContext value={sheet}>
      <SheetPrimitive.Root
        data-slot='sheet'
        onOpenChange={onOpenChange}
        open={open}
        {...props}
      />
    </SheetContext>
  );
}

function SheetSwipeArea(props: React.ComponentProps<'div'>) {
  const { content, onOpenChange, overlay } = useSheet();
  const area = React.useRef<HTMLDivElement>(null);

  const swipeable = onOpenChange !== undefined;

  const change = React.useEffectEvent((open: boolean) => onOpenChange?.(open));

  React.useEffect(() => {
    if (!area.current || !swipeable) {
      return undefined;
    }

    const parts = { content, overlay };

    return watchSwipe(area.current, {
      direction: 'right',
      onEnd: (completed) => {
        release(parts, 'left', completed);

        if (!completed) {
          change(false);
        }
      },
      onMove: (progress) => pull(parts, 'left', 1 - progress),
      onStart: () => flushSync(() => change(true)),
      size: () => sizeOf(parts, 'left'),
    });
  }, [content, overlay, swipeable]);

  return <div data-slot='sheet-swipe-area' {...props} ref={area} />;
}

function SwipeAway({ side }: { side: Side }) {
  const { content, onOpenChange, overlay } = useSheet();

  const swipeable = onOpenChange !== undefined;

  const close = React.useEffectEvent(() => onOpenChange?.(false));

  React.useEffect(() => {
    if (!swipeable) {
      return undefined;
    }

    return watchSwipeAway({ content, overlay }, side, close);
  }, [content, overlay, side, swipeable]);

  if (side !== 'bottom' || !swipeable) {
    return null;
  }

  return (
    <div
      aria-hidden='true'
      className='mx-auto mt-2 hidden h-1 w-9 shrink-0 rounded-full bg-foreground/20 pointer-coarse:block'
    />
  );
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot='sheet-trigger' {...props} />;
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot='sheet-overlay'
      className={cn(
        'fixed inset-0 z-50 bg-black/10 transition-opacity duration-base ease-out supports-backdrop-filter:backdrop-blur-xs motion-reduce:transition-none data-open:animate-in data-open:fade-in-0 data-pulled:data-open:animate-none data-closed:animate-out data-closed:ease-in data-closed:fade-out-0',
        className
      )}
      {...props}
    />
  );
}

function SheetContent({
  className,
  children,
  onBlur,
  onCloseAutoFocus,
  onEscapeKeyDown,
  onInteractOutside,
  onOpenAutoFocus,
  side = 'right',
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: Side;
  showCloseButton?: boolean;
}) {
  const { content, onOpenChange, overlay } = useSheet();

  return (
    <SheetPrimitive.Portal>
      <SheetOverlay ref={overlay} />
      <SheetPrimitive.Content
        data-slot='sheet-content'
        data-side={side}
        className={cn(
          'fixed z-50 flex flex-col gap-4 bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg transition duration-slow ease-out data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=bottom]:pb-safe-0 data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b motion-reduce:transition-none data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-pulled:data-open:animate-none data-[side=bottom]:data-open:slide-in-from-bottom data-[side=left]:data-open:slide-in-from-left data-[side=right]:data-open:slide-in-from-right-10 data-[side=top]:data-open:slide-in-from-top-10 data-closed:animate-out data-closed:ease-in data-closed:fade-out-0 data-pulled:data-closed:ease-out data-[side=bottom]:data-closed:slide-out-to-bottom data-[side=left]:data-closed:slide-out-to-left data-[side=right]:data-closed:slide-out-to-right-10 data-[side=top]:data-closed:slide-out-to-top-10',
          className
        )}
        onEscapeKeyDown={(event) => {
          onEscapeKeyDown?.(event);

          if (
            event.target instanceof Element &&
            event.target.closest('[data-keeps-escape]')
          ) {
            event.preventDefault();
          }
        }}
        onInteractOutside={keepOpenForToasts(onInteractOutside)}
        {...useReturnFocus({ onBlur, onCloseAutoFocus, onOpenAutoFocus })}
        {...props}
        ref={content}
      >
        <SwipeAway side={side} />
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close data-slot='sheet-close' asChild>
            <Button
              variant='ghost'
              className={cn(
                'absolute top-3 right-3',
                side === 'bottom' && onOpenChange && 'pointer-coarse:top-6'
              )}
              size='icon-sm'
            >
              <XIcon />
              <span className='sr-only'>Close</span>
            </Button>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot='sheet-header'
      className={cn('flex flex-col gap-0.5 p-4', className)}
      {...props}
    />
  );
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot='sheet-title'
      className={cn(
        'font-heading text-base font-medium text-foreground',
        className
      )}
      {...props}
    />
  );
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot='sheet-description'
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetSwipeArea,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
};

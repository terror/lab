import { watchSwipe } from '@/lib/feel/swipe';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { flushSync } from 'react-dom';

const SLIDE = { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };

export function SwipeBack({
  behind,
  className,
  onBack,
  place,
  ref,
  ...props
}: React.ComponentProps<'div'> & {
  behind: React.ReactNode;
  onBack: (() => void) | undefined;
  place: string;
  ref: React.RefObject<HTMLDivElement | null>;
}) {
  const [pulled, setPulled] = React.useState<string>();

  const enabled = onBack !== undefined;

  const pulling = pulled === place;

  const back = React.useEffectEvent(() => onBack?.());

  React.useEffect(() => {
    const page = ref.current;

    if (!page || !enabled) {
      return undefined;
    }

    const move = (by: number) => {
      page.style.transform = `translateX(${by * 100}%)`;
    };

    let slide: Animation | undefined;

    const stop = watchSwipe(page, {
      direction: 'right',
      onEnd: (completed) => {
        if (completed) {
          stop();
        }

        const from = page.style.transform;

        move(completed ? 1 : 0);

        slide = page.animate(
          { transform: [from, page.style.transform] },
          SLIDE
        );

        slide.addEventListener('finish', () => {
          if (completed) {
            back();
          } else {
            page.style.removeProperty('transform');
            setPulled(undefined);
          }
        });
      },
      onMove: move,
      onStart: () => {
        slide?.cancel();
        flushSync(() => setPulled(place));
      },
      size: () => Math.max(page.offsetWidth, 1),
    });

    return () => {
      stop();
      slide?.cancel();
      page.style.removeProperty('transform');
      setPulled(undefined);
    };
  }, [enabled, place, ref]);

  return (
    <div className='relative flex min-h-0 flex-1 flex-col overflow-hidden'>
      {pulling && (
        <div
          aria-hidden='true'
          className='absolute inset-0 overflow-hidden'
          inert
        >
          {behind}
        </div>
      )}
      <div
        className={cn(
          'relative bg-background',
          pulling && 'shadow-lg',
          className
        )}
        ref={ref}
        {...props}
      />
    </div>
  );
}

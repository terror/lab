import { glideOrigin, holdGlide } from '@/lib/feel/glide';
import { spring } from '@/lib/feel/motion';
import { useMediaQuery } from '@/lib/media';
import { animate } from 'motion/react';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';

export function ComposerDock({
  arriving = false,
  children,
  className,
  place,
}: {
  arriving?: boolean;
  children: ReactNode;
  className?: string;
  place: 'chat' | 'home';
}) {
  const [origin] = useState(() => glideOrigin(place));
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const dock = useRef<HTMLDivElement>(null);
  const glider = useRef<HTMLDivElement>(null);

  useLayoutEffect(
    () =>
      holdGlide({
        arriving,
        place,
        top: () => glider.current?.getBoundingClientRect().top,
      }),
    [arriving, place]
  );

  useLayoutEffect(() => {
    const top = dock.current?.getBoundingClientRect().top;
    const element = glider.current;

    if (reduced || origin === undefined || top === undefined || !element) {
      return undefined;
    }

    return animate(
      element,
      { transform: [`translateY(${origin - top}px)`, 'translateY(0px)'] },
      spring.glide
    ).stop;
  }, [origin, reduced]);

  return (
    <div
      ref={dock}
      className={className}
      data-lifts={place === 'chat' ? '' : undefined}
    >
      <div ref={glider}>{children}</div>
    </div>
  );
}

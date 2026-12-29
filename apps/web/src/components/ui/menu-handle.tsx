import { usePhone } from '@/lib/media';
import { useEffect, useRef } from 'react';

import { watchSwipeAway } from './swipe-away';

export function MenuHandle() {
  const phone = usePhone();
  const handle = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const menu = handle.current?.parentElement;

    if (!phone || !menu) {
      return undefined;
    }

    return watchSwipeAway(
      { content: { current: menu }, overlay: { current: null } },
      'bottom',
      () =>
        menu.dispatchEvent(
          new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' })
        )
    );
  }, [phone]);

  return phone ? (
    <div
      ref={handle}
      aria-hidden='true'
      className='mx-auto mt-1 mb-2 h-1 w-9 shrink-0 rounded-full bg-foreground/20'
      data-slot='menu-handle'
    />
  ) : null;
}

import { Button } from '@/components/ui/button';
import { useMoment } from '@/lib/feel/moment';
import type { MouseEvent, ReactNode } from 'react';

import { hop, jolt, swing } from './nudges';
import { ObjectLabel, objectButton } from './object-label';

function poke({ currentTarget }: MouseEvent) {
  const bell = currentTarget.querySelector('[data-part="bell"]');
  const object = currentTarget.querySelector('[data-part="object"]');

  if (object) {
    hop(object);
  }

  if (bell) {
    swing(bell);
  }

  jolt(currentTarget);
}

export function Thing({
  children,
  className,
  href,
  label,
  labelClassName,
  onPress,
  pressed,
}: {
  children: ReactNode;
  className: string;
  label: string;
  labelClassName?: string;
} & (
  | { href: string; onPress?: never; pressed?: never }
  | { href?: never; onPress?: () => void; pressed?: boolean }
)) {
  const pokes = useMoment('landing.poke').on;

  const object = (
    <ObjectLabel
      className={className}
      label={label}
      labelClassName={labelClassName}
    >
      {children}
    </ObjectLabel>
  );

  if (href) {
    return (
      <Button asChild className={objectButton} variant='link'>
        <a href={href}>{object}</a>
      </Button>
    );
  }

  return (
    <Button
      aria-pressed={pressed}
      className={objectButton}
      onClick={(event) => {
        if (pokes) {
          poke(event);
        }

        onPress?.();
      }}
      variant='link'
    >
      {object}
    </Button>
  );
}

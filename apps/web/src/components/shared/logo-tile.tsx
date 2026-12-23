import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

const sizes = {
  bare: { icon: 'size-5', tile: 'size-5 bg-transparent text-sm' },
  default: { icon: 'size-4.5', tile: 'size-9 rounded-xl text-sm' },
  sm: { icon: 'size-3', tile: 'size-5 rounded-md text-xs' },
};

export function LogoTile({
  children,
  className,
  logo,
  size = 'default',
}: {
  children: ReactNode;
  className?: string;
  logo: string | undefined;
  size?: keyof typeof sizes;
}) {
  return (
    <span
      aria-hidden='true'
      className={cn(
        'flex shrink-0 items-center justify-center bg-foreground/8 font-semibold text-foreground',
        sizes[size].tile,
        className
      )}
    >
      {logo ? (
        <span
          className={cn('bg-current', sizes[size].icon)}
          style={{
            maskImage: `url(${JSON.stringify(logo)})`,
            maskPosition: 'center',
            maskRepeat: 'no-repeat',
            maskSize: 'contain',
          }}
        />
      ) : (
        children
      )}
    </span>
  );
}

import type { ComponentProps } from 'react';

const sizes = {
  default: 'h-8 gap-1.5 rounded-control px-2.5',
  icon: 'size-8 rounded-control',
  large: 'h-11 w-full gap-1.5 rounded-xl px-2.5',
};

const variants = {
  default: 'bg-primary text-primary-foreground hover:bg-primary/80',
  ghost: 'hover:bg-muted',
  quiet: 'text-muted-foreground hover:bg-muted hover:text-foreground',
};

export function Button({
  size = 'default',
  variant = 'default',
  ...props
}: Omit<ComponentProps<'button'>, 'className'> & {
  size?: keyof typeof sizes;
  variant?: keyof typeof variants;
}) {
  return (
    <button
      className={`inline-flex min-w-0 items-center justify-center text-sm font-medium transition-all select-none active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 ${sizes[size]} ${variants[variant]}`}
      type='button'
      {...props}
    />
  );
}

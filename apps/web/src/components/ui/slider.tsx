import { cn } from '@/lib/utils';
import { Slider as SliderPrimitive } from 'radix-ui';
import * as React from 'react';

function Slider({
  className,
  label,
  valueText,
  ...props
}: Omit<
  React.ComponentProps<typeof SliderPrimitive.Root>,
  'aria-label' | 'children'
> & { label: string; valueText?: string }) {
  return (
    <SliderPrimitive.Root
      data-slot='slider'
      className={cn(
        'relative flex h-7 w-40 touch-none items-center select-none data-disabled:opacity-50',
        className
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot='slider-track'
        className='relative h-1 grow overflow-hidden rounded-full bg-input'
      >
        <SliderPrimitive.Range
          data-slot='slider-range'
          className='absolute h-full bg-foreground'
        />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={label}
        aria-valuetext={valueText}
        data-slot='slider-thumb'
        className='hit-area relative block size-4 rounded-full border bg-background shadow-sm'
      />
    </SliderPrimitive.Root>
  );
}

export { Slider };

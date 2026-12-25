import { spring } from '@/lib/feel/motion';
import * as motion from 'motion/react';

export function springFit(element: Element, name: 'lively' | 'pop') {
  const style = getComputedStyle(element);

  const duration = Number.parseFloat(
    style.getPropertyValue(`--${name}-duration`)
  );

  const generator = motion.spring({ ...spring[name], keyframes: [0, 1] });

  const stops =
    style.getPropertyValue(`--${name}`).match(/[\d.]+ [\d.]+%/g) ?? [];

  const drift = stops.map((stop) => {
    const [value = 0, at = 0] = stop.split(' ').map(Number.parseFloat);

    return Math.abs(generator.next((at / 100) * duration).value - value);
  });

  return { drift: Math.max(...drift) < 0.01, stops: stops.length };
}

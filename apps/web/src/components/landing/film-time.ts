import type { CSSProperties } from 'react';

export function share(at: number, from: number, to: number) {
  return Math.min(1, Math.max(0, (at - from) / (to - from)));
}

export function glide(progress: number) {
  return progress < 0.5 ? 4 * progress ** 3 : 1 - (2 - 2 * progress) ** 3 / 2;
}

export function settle(progress: number) {
  return 1 - (1 - progress) ** 4;
}

export function spring(progress: number) {
  return progress >= 1
    ? 1
    : 1 -
        Math.exp(-6.5 * progress) *
          Math.cos(9 * progress) *
          (1 - progress * 0.2);
}

export function rise(at: number, from: number, drop = 24): CSSProperties {
  const progress = share(at, from, from + 0.5);
  const landed = spring(progress);

  return {
    opacity: Math.min(1, progress * 3),
    transform: `translateY(${drop * (1 - landed)}px) scale(${0.94 + 0.06 * landed})`,
  };
}

export function scatter(x: number, y: number) {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43_758.5453;

  return value - Math.floor(value);
}

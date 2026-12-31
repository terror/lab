import { PHONE } from '@/lib/media';
import { vi } from 'vitest';

const matchMedia = window.matchMedia.bind(window);

function answer(query: string, media: 'all' | 'not all') {
  vi.spyOn(window, 'matchMedia').mockImplementation((asked) =>
    matchMedia(asked === query ? media : asked)
  );
}

export function onPhone() {
  answer(PHONE, 'all');
}

export function point(pointer: 'coarse' | 'fine') {
  answer('(pointer: coarse)', pointer === 'coarse' ? 'all' : 'not all');
}

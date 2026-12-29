import { loadOnce } from './load-once';

export const loadMaths = loadOnce(async () => {
  const [{ math }] = await Promise.all([
    import('@streamdown/math'),
    import('katex/dist/katex.min.css'),
  ]);

  return math;
});

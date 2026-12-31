import { loadOnce } from './load-once';

export const loadMaths = loadOnce(async () => {
  const modules = await Promise.all([
    import('@streamdown/math'),
    import('katex/dist/katex.min.css'),
  ]).catch(() => undefined);

  return modules?.[0].math;
});

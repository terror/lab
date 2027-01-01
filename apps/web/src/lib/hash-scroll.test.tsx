import { renderWithRouter } from '@/test/helpers';
import { useLocation } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { expect, test } from 'vitest';

import { useHashScroll } from './hash-scroll';

function Page({ name }: { name: string }) {
  useHashScroll();

  return (
    <div style={{ height: 5000, paddingTop: 3000 }}>
      <h2 id={name} style={{ margin: 0 }}>
        {name}
      </h2>
    </div>
  );
}

function Pages() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const [shown, setShown] = useState(pathname);

  useEffect(() => {
    const timer = setTimeout(() => setShown(pathname), 50);

    return () => clearTimeout(timer);
  }, [pathname]);

  return <Page key={shown} name={shown.slice(1)} />;
}

async function scrollTo(top: number) {
  const scrolled = new Promise((resolve) => {
    window.addEventListener('scroll', resolve, { once: true });
  });

  window.scrollTo(0, top);

  await scrolled;
}

test('going back or forward returns to where you were, and a link starts at the top or its heading', async () => {
  const { router } = await renderWithRouter(Pages, { path: '/foo' });

  const after = async (go: () => void) => {
    const rendered = new Promise<void>((resolve) => {
      const stop = router.subscribe('onRendered', () => {
        stop();
        resolve();
      });
    });

    go();

    await rendered;
    await new Promise((resolve) => setTimeout(resolve, 150));

    return Math.round(window.scrollY);
  };

  await scrollTo(1200);

  expect(await after(() => router.history.push('/bar'))).toBe(0);

  await scrollTo(300);

  expect(await after(() => router.history.back())).toBe(1200);
  expect(await after(() => router.history.forward())).toBe(300);
  expect(await after(() => router.history.back())).toBe(1200);
  expect(await after(() => router.history.push('/foo#foo'))).toBe(3000);
  expect(await after(() => router.history.back())).toBe(1200);
  expect(await after(() => router.history.push('/bar'))).toBe(0);

  await scrollTo(500);

  expect(await after(() => router.history.push('/baz#baz'))).toBe(3000);
  expect(await after(() => router.history.back())).toBe(500);
});

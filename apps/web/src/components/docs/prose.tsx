import { hooks, scrollingTable } from '@/components/markdown/hooks';
import { loadWords } from '@/components/markdown/load-words';
import { usePrepared } from '@/components/markdown/prepared';
import { useHashScroll } from '@/lib/hash-scroll';
import { useRouter } from '@tanstack/react-router';
import { type ReactNode, Suspense, use, useEffect } from 'react';

import { anchorOf } from './blocks';
import { ProseSkeleton } from './loading';

const controls = { code: { copy: true, download: false } };

const link =
  'font-medium underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground';

function styled(name: string, className: string) {
  return (html: string) =>
    html.replace(`data-markdown="${name}"`, `class="${className}"`);
}

function heading(className: string) {
  return (html: string) => {
    const template = document.createElement('template');

    template.innerHTML = html;

    const [shown] = template.content.children;

    if (!shown) {
      return html;
    }

    shown.className = className;
    shown.id = anchorOf(shown.textContent);
    shown.removeAttribute('data-markdown');

    shown.innerHTML = shown.innerHTML.replace(
      /^(\d+)\. /,
      '<span class="mr-3 text-muted-foreground">$1</span>'
    );

    return template.innerHTML;
  };
}

const components = {
  ...hooks,
  a: styled('a', link),
  h1: styled(
    'h1',
    'text-3xl/9 font-semibold tracking-tight text-balance md:text-4xl/11'
  ),
  h2: heading('scroll-mt-24 pt-7 text-xl font-semibold tracking-tight'),
  h3: heading('scroll-mt-24 pt-3 font-semibold'),
  li: styled('li', 'py-1 pl-1.5 [&>p]:inline'),
  ol: styled(
    'ol',
    'list-outside list-decimal pl-5.5 marker:text-muted-foreground'
  ),
  table: scrollingTable,
  ul: styled(
    'ul',
    'list-outside list-disc pl-5.5 marker:text-muted-foreground'
  ),
};

export function Markdown({ children }: { children: string }) {
  const { plugins, words } = use(loadWords());

  return (
    <words.Markdown
      components={components}
      controls={controls}
      lineNumbers={false}
      mode='static'
      plugins={plugins}
    >
      {children}
    </words.Markdown>
  );
}

function useDocsLinks(root: ReturnType<typeof usePrepared>) {
  const router = useRouter();

  useEffect(() => {
    const { current } = root;

    const open = (event: MouseEvent) => {
      const { altKey, button, ctrlKey, metaKey, shiftKey, target } = event;

      const href =
        target instanceof Element &&
        target.closest('a[href^="/docs"]')?.getAttribute('href');

      if (!href || button || altKey || ctrlKey || metaKey || shiftKey) {
        return;
      }

      event.preventDefault();

      const [to, hash] = href.split('#');

      void router.navigate({ hash, to });
    };

    current?.addEventListener('click', open);

    return () => current?.removeEventListener('click', open);
  }, [root, router]);
}

function Arrival({ children }: { children: ReactNode }) {
  use(loadWords());
  useHashScroll();

  return children;
}

export function Prose({ children }: { children: ReactNode }) {
  const prepared = usePrepared();

  useDocsLinks(prepared);

  return (
    <div
      className='text-base/7 [&_pre]:tracking-tight [&_pre]:wrap-anywhere [&_pre_code]:whitespace-pre-wrap! max-md:[&_table:not(:has(th:nth-child(3)))]:w-full! [&_td:first-child_code]:whitespace-nowrap'
      ref={prepared}
    >
      <Suspense fallback={<ProseSkeleton />}>
        <Arrival>{children}</Arrival>
      </Suspense>
    </div>
  );
}

import { loadMarkdown } from '@/components/markdown/load-markdown';
import { useHashScroll } from '@/lib/hash-scroll';
import { Link } from '@tanstack/react-router';
import { type ComponentProps, type ReactNode, Suspense, use } from 'react';

import { anchorOf } from './blocks';
import { ProseSkeleton } from './loading';

const controls = { code: { copy: true, download: false }, table: false };

const linkSafety = { enabled: false };

const link =
  'font-medium underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground';

function anchor(children: unknown) {
  return typeof children === 'string' ? anchorOf(children) : undefined;
}

function Numbered({ children }: { children: ReactNode }) {
  const [, number, title] =
    (typeof children === 'string' && /^(\d+)\. (.+)$/.exec(children)) || [];

  return number === undefined ? (
    children
  ) : (
    <>
      <span className='mr-3 text-muted-foreground'>{number}</span>
      {title}
    </>
  );
}

const components = {
  a: ({ children, href = '' }: ComponentProps<'a'>) => {
    const [to, hash] = href.split('#');

    return href.startsWith('/docs') ? (
      <Link className={link} hash={hash} to={to}>
        {children}
      </Link>
    ) : (
      <a className={link} href={href} rel='noreferrer' target='_blank'>
        {children}
      </a>
    );
  },
  h1: ({ children }: ComponentProps<'h1'>) => (
    <h1 className='text-3xl/9 font-semibold tracking-tight text-balance md:text-4xl/11'>
      {children}
    </h1>
  ),
  h2: ({ children }: ComponentProps<'h2'>) => (
    <h2
      className='scroll-mt-24 pt-7 text-xl font-semibold tracking-tight'
      id={anchor(children)}
    >
      <Numbered>{children}</Numbered>
    </h2>
  ),
  h3: ({ children }: ComponentProps<'h3'>) => (
    <h3 className='scroll-mt-24 pt-3 font-semibold' id={anchor(children)}>
      {children}
    </h3>
  ),
  li: ({ children }: ComponentProps<'li'>) => (
    <li className='py-1 pl-1.5 [&>p]:inline'>{children}</li>
  ),
  ol: ({ children }: ComponentProps<'ol'>) => (
    <ol className='list-outside list-decimal pl-5.5 marker:text-muted-foreground'>
      {children}
    </ol>
  ),
  ul: ({ children }: ComponentProps<'ul'>) => (
    <ul className='list-outside list-disc pl-5.5 marker:text-muted-foreground'>
      {children}
    </ul>
  ),
};

export function Markdown({ children }: { children: string }) {
  const { plugins, streamdown } = use(loadMarkdown());

  return (
    <streamdown.Streamdown
      components={components}
      controls={controls}
      lineNumbers={false}
      linkSafety={linkSafety}
      mode='static'
      plugins={plugins}
      tableMaxHeight='none'
    >
      {children}
    </streamdown.Streamdown>
  );
}

function Arrival({ children }: { children: ReactNode }) {
  use(loadMarkdown());
  useHashScroll();

  return children;
}

export function Prose({ children }: { children: ReactNode }) {
  return (
    <div className='text-base/7 [&_pre]:tracking-tight [&_pre]:wrap-anywhere [&_pre]:whitespace-pre-wrap max-md:[&_table]:w-full! [&_td:first-child_code]:whitespace-nowrap'>
      <Suspense fallback={<ProseSkeleton />}>
        <Arrival>{children}</Arrival>
      </Suspense>
    </div>
  );
}

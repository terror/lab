import { loadMarkdown } from '@/components/markdown/load-markdown';
import { Link, useLocation } from '@tanstack/react-router';
import { type ComponentProps, Suspense, use, useEffect } from 'react';

import { ProseSkeleton } from './loading';

const linkSafety = { enabled: false };

const link =
  'font-medium underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground';

function anchor(children: unknown) {
  return typeof children === 'string'
    ? children
        .toLowerCase()
        .replaceAll(/[^a-z0-9]+/g, '-')
        .replaceAll(/^-|-$/g, '')
    : undefined;
}

const components = {
  a: ({ children, href = '' }: ComponentProps<'a'>) =>
    href.startsWith('/docs') ? (
      <Link className={link} to={href}>
        {children}
      </Link>
    ) : (
      <a className={link} href={href} rel='noreferrer' target='_blank'>
        {children}
      </a>
    ),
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
      {children}
    </h2>
  ),
  h3: ({ children }: ComponentProps<'h3'>) => (
    <h3 className='scroll-mt-24 pt-3 font-semibold' id={anchor(children)}>
      {children}
    </h3>
  ),
};

function Rendered({ children }: { children: string }) {
  const { plugins, streamdown } = use(loadMarkdown());

  const hash = useLocation({ select: (location) => location.hash });

  useEffect(() => {
    const target = hash ? document.getElementById(hash) : null;

    if (target) {
      target.scrollIntoView();
    } else {
      window.scrollTo(0, 0);
    }
  }, [hash]);

  return (
    <streamdown.Streamdown
      components={components}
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

export function Prose({ children }: { children: string }) {
  return (
    <div className='text-base/7'>
      <Suspense fallback={<ProseSkeleton />}>
        <Rendered>{children}</Rendered>
      </Suspense>
    </div>
  );
}

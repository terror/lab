import { Button } from '@/components/ui/button';
import { LabMark } from '@/components/ui/lab-mark';
import { Link, Navigate } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';

import { type Page, docs } from './pages';
import { Prose } from './prose';

const all = docs.sections.flatMap(({ pages }) => pages);

function Frame({ children, title }: { children: ReactNode; title: string }) {
  useEffect(() => {
    document.title = `${title} · Lab`;

    return () => {
      document.title = 'Lab';
    };
  }, [title]);

  return (
    <div className='min-h-svh px-6 text-base'>
      <div className='mx-auto max-w-5xl'>
        <header className='flex h-20 items-center justify-between'>
          <Link
            className='flex h-11 items-center gap-3 font-semibold tracking-tight'
            params={{ _splat: '' }}
            to='/docs/$'
          >
            <LabMark />
            Lab
          </Link>
          <Button asChild className='h-11 px-4 text-base' variant='secondary'>
            <a href='/'>Open Lab</a>
          </Button>
        </header>
        {children}
      </div>
    </div>
  );
}

function Contents() {
  return (
    <main className='pt-6 pb-24 md:pt-10'>
      <div className='max-w-3xl'>
        <Prose>{docs.intro}</Prose>
      </div>
      <div className='mt-14 grid gap-x-12 gap-y-12 sm:grid-cols-2 bench:grid-cols-3'>
        {docs.sections.map(({ name, pages }) => (
          <section key={name}>
            <h2 className='text-sm font-medium text-muted-foreground'>
              {name}
            </h2>
            <ul className='mt-2'>
              {pages.map(({ detail, path, title }) => (
                <li key={path}>
                  <Link
                    className='-mx-3 block rounded-xl px-3 py-3 transition-colors hover:bg-muted'
                    params={{ _splat: path }}
                    to='/docs/$'
                  >
                    <span className='block font-medium'>{title}</span>
                    <span className='mt-0.5 block text-pretty text-muted-foreground'>
                      {detail}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}

function Sidebar() {
  return (
    <nav
      aria-label='Documentation'
      className='sticky top-10 hidden w-52 shrink-0 self-start md:block'
    >
      {docs.sections.map(({ name, pages }) => (
        <div key={name} className='mb-7'>
          <h2 className='px-3 text-sm font-medium text-muted-foreground'>
            {name}
          </h2>
          <ul className='mt-1.5 flex flex-col gap-0.5'>
            {pages.map(({ path, title }) => (
              <li key={path}>
                <Link
                  activeProps={{ className: 'bg-muted font-medium' }}
                  className='flex min-h-8 items-center rounded-lg px-3 py-1 text-sm transition-colors hover:bg-muted'
                  params={{ _splat: path }}
                  to='/docs/$'
                >
                  {title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Article({ page }: { page: Page }) {
  const next = all[all.indexOf(page) + 1];

  return (
    <div className='flex gap-16 pt-4 pb-24 md:pt-10'>
      <Sidebar />
      <main className='max-w-2xl min-w-0 flex-1'>
        <Link
          className='mb-2 flex h-11 items-center text-muted-foreground md:hidden'
          params={{ _splat: '' }}
          to='/docs/$'
        >
          All documentation
        </Link>
        <Prose key={page.path}>{page.source}</Prose>
        {next && (
          <Link
            className='group mt-16 flex items-center justify-between gap-4 rounded-card bg-muted p-5'
            params={{ _splat: next.path }}
            to='/docs/$'
          >
            <span className='min-w-0'>
              <span className='block text-sm text-muted-foreground'>Next</span>
              <span className='block font-medium'>{next.title}</span>
            </span>
            <ArrowRight
              aria-hidden='true'
              className='size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1'
            />
          </Link>
        )}
      </main>
    </div>
  );
}

export function Docs({ path }: { path: string }) {
  if (path === '') {
    return (
      <Frame title='Documentation'>
        <Contents />
      </Frame>
    );
  }

  const page = all.find((candidate) => candidate.path === path);

  return page ? (
    <Frame title={page.title}>
      <Article page={page} />
    </Frame>
  ) : (
    <Navigate params={{ _splat: '' }} replace to='/docs/$' />
  );
}

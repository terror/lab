import { usePageTitle } from '@/lib/page-title';
import { cn } from '@/lib/utils';
import type { Page } from '@lab/protocol/docs';
import { Link, Navigate } from '@tanstack/react-router';
import { ArrowRight, ChevronRight } from 'lucide-react';

import { sectionsOf } from './blocks';
import { Body } from './body';
import { Frame } from './frame';
import { House, hasRoom } from './house';
import { docs } from './pages';
import { Markdown, Prose } from './prose';
import { DocsSearch } from './search';

const MOST_SECTIONS = 8;

const all = docs.sections.flatMap(({ pages }) => pages);

const rooms = all.filter(hasRoom);

const shelves = docs.sections
  .map(({ name, pages }) => ({
    name,
    pages: pages.filter((page) => !hasRoom(page)),
  }))
  .filter(({ pages }) => pages.length > 0);

function Contents() {
  return (
    <main className='pt-6 pb-24 md:pt-10'>
      <div className='min-h-76 max-w-3xl md:min-h-50'>
        <Prose>
          <Markdown>{docs.intro}</Markdown>
        </Prose>
      </div>
      <div className='mt-10'>
        <House pages={rooms} />
      </div>
      <div className='mt-14 grid gap-x-8 gap-y-14 sm:grid-cols-2 bench:grid-cols-4'>
        {shelves.map(({ name, pages }) => (
          <section
            key={name}
            className={cn(pages.length > 1 && 'col-span-full')}
          >
            <h2 className='text-sm font-medium text-muted-foreground'>
              {name}
            </h2>
            <ul
              className={cn(
                'mt-2 grid gap-x-8',
                pages.length > 1 && 'sm:grid-cols-2 bench:grid-cols-4'
              )}
            >
              {pages.map(({ detail, path, title }) => (
                <li key={path}>
                  <Link
                    className='-mx-3 block h-full rounded-xl px-3 py-3 transition-colors hover:bg-muted'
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

function Sections({ page }: { page: Page }) {
  const sections = sectionsOf(page.source);

  if (sections.length > MOST_SECTIONS) {
    return null;
  }

  return (
    <ul className='py-1'>
      {sections.map(({ anchor, title }) => (
        <li key={anchor}>
          <Link
            className='flex min-h-7.5 items-center py-1 pr-3 pl-6 text-sm text-muted-foreground transition-colors hover:text-foreground'
            hash={anchor}
            params={{ _splat: page.path }}
            to='/docs/$'
          >
            {title}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Sidebar({ current }: { current: Page }) {
  return (
    <nav
      aria-label='Documentation'
      className='sticky top-0 hidden max-h-svh w-52 shrink-0 self-start overflow-y-auto py-10 md:block'
    >
      {docs.sections.map(({ name, pages }) => (
        <details
          key={name}
          className='group mb-3'
          open={pages.includes(current)}
        >
          <summary className='flex min-h-8 list-none items-center justify-between rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden'>
            {name}
            <ChevronRight
              aria-hidden='true'
              className='size-4 transition-transform group-open:rotate-90'
            />
          </summary>
          <ul className='mt-1 mb-5 flex flex-col gap-0.5'>
            {pages.map((page) => (
              <li key={page.path}>
                <Link
                  activeProps={{ className: 'bg-muted font-medium' }}
                  className='flex min-h-8 items-center rounded-lg px-3 py-1 text-sm transition-colors hover:bg-muted'
                  params={{ _splat: page.path }}
                  to='/docs/$'
                >
                  {page.title}
                </Link>
                {page === current && <Sections page={page} />}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </nav>
  );
}

function Article({ page }: { page: Page }) {
  const next = all[all.indexOf(page) + 1];

  return (
    <div className='flex gap-16 pt-4 pb-24 md:pt-0'>
      <Sidebar current={page} />
      <main className='max-w-2xl min-w-0 flex-1 md:pt-10'>
        <Link
          className='mb-2 flex h-11 items-center text-muted-foreground md:hidden'
          params={{ _splat: '' }}
          to='/docs/$'
        >
          All documentation
        </Link>
        <Prose key={page.path}>
          <Body source={page.source} />
        </Prose>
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
  const page = all.find((candidate) => candidate.path === path);

  usePageTitle(page?.title ?? 'Documentation');

  if (!page && path !== '') {
    return <Navigate params={{ _splat: '' }} replace to='/docs/$' />;
  }

  return (
    <Frame action={<DocsSearch />} label='All documentation' to='/docs'>
      {page ? <Article page={page} /> : <Contents />}
    </Frame>
  );
}

import { usePageTitle } from '@/lib/page-title';
import type { Page } from '@lab/protocol/docs';
import { Link, Navigate } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';

import { Frame } from './frame';
import { House, hasRoom } from './house';
import { docs } from './pages';
import { Prose } from './prose';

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
      <div className='min-h-58 max-w-3xl md:min-h-39'>
        <Prose>{docs.intro}</Prose>
      </div>
      <div className='mt-10'>
        <House pages={rooms} />
      </div>
      {shelves.map(({ name, pages }) => (
        <section key={name} className='mt-14'>
          <h2 className='text-sm font-medium text-muted-foreground'>{name}</h2>
          <ul className='mt-2 grid gap-x-8 sm:grid-cols-2 bench:grid-cols-4'>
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
  const page = all.find((candidate) => candidate.path === path);

  usePageTitle(page?.title ?? 'Documentation');

  if (!page && path !== '') {
    return <Navigate params={{ _splat: '' }} replace to='/docs/$' />;
  }

  return (
    <Frame label='All documentation' to='/docs'>
      {page ? <Article page={page} /> : <Contents />}
    </Frame>
  );
}

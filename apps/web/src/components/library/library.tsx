import { TileSkeletons } from '@/components/files/library-tile';
import { Viewer } from '@/components/library/library-viewer';
import { LoadError } from '@/components/shared/load-error';
import { MorePages } from '@/components/shared/load-more';
import { LayoutScope } from '@/components/ui/layout-scope';
import { Page, PageHeader } from '@/components/ui/page';
import { Pills } from '@/components/ui/pills';
import { SearchField } from '@/components/ui/search-field';
import {
  type LibraryItem,
  type LibraryKind,
  librarySearchSchema,
  useLibraryApps,
  useLibrarySearch,
} from '@/lib/data/library';
import { type NextPage, loadedItems } from '@/lib/data/paged-list';
import { useMoment } from '@/lib/feel/moment';
import { fade } from '@/lib/feel/motion';
import { period } from '@/lib/time';
import {
  useLocation,
  useNavigate,
  useRouter,
  useSearch as useLocationSearch,
} from '@tanstack/react-router';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { z } from 'zod';

import { useArrivals } from './library-arrivals';
import { LibraryEmpty } from './library-empty';
import { AppShelf, Shelf, grid } from './library-shelf';

type Filter = 'all' | 'app' | LibraryKind;

const filters: { label: string; value: Filter }[] = [
  { label: 'All', value: 'all' },
  { label: 'Apps', value: 'app' },
  { label: 'Images', value: 'image' },
  { label: 'Files', value: 'file' },
];

const APP_PREVIEW = 4;

const RESHELVE_LIMIT = 60;

const settle = {
  animate: {
    opacity: 1,
    transition: { ...fade.base, delay: fade.leave.duration },
  },
  exit: { opacity: 0, transition: fade.leave },
  initial: { opacity: 0 },
} as const;

function groupByPeriod(items: LibraryItem[]) {
  const now = new Date();

  const groups = new Map<string, LibraryItem[]>();

  for (const item of items) {
    const key = period(item.createdAt, now);

    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  return [...groups];
}

export function Library() {
  const {
    filter = 'all',
    item: open,
    q = '',
  } = librarySearchSchema.parse(useLocationSearch({ strict: false }));

  const navigate = useNavigate();
  const { history } = useRouter();

  const location = useLocation();
  const [stepped, setStepped] = useState(false);
  const closing = useRef<typeof location>(undefined);

  const visitWith = (
    change: z.output<typeof librarySearchSchema>,
    opening = false
  ) =>
    void navigate({
      replace: !opening,
      search: (current) => ({ ...current, ...change }),
      state: opening ? { covered: 'address' } : true,
      to: '/library',
    });

  const setFilter = (next: Filter) =>
    visitWith({ filter: next === 'all' ? undefined : next });

  const openFile = (item: number) => {
    setStepped(false);
    visitWith({ item }, true);
  };

  const closeFile = () => {
    if (closing.current === location) {
      return;
    }

    closing.current = location;
    setStepped(false);

    if (location.state.covered) {
      history.back();
    } else {
      visitWith({ item: undefined });
    }
  };

  const grows = useMoment('places.grow').on;

  const kind = filter === 'all' || filter === 'app' ? undefined : filter;

  const library = useLibrarySearch(kind, q);

  const { list, query, search, setSearch } = library;

  const [visited, setVisited] = useState(q);

  if (visited !== q) {
    setVisited(q);

    if (q !== query) {
      setSearch(q);
    }
  }

  const keepQuery = useEffectEvent((next: string) => {
    if (next !== q) {
      visitWith({ q: next || undefined });
    }
  });

  useEffect(() => {
    keepQuery(query);
  }, [query]);

  const made = useLibraryApps(query);

  const showsApps = kind === undefined;
  const showsItems = filter !== 'app';

  const pending =
    (showsItems && list.status === 'loading') || (showsApps && made.isPending);

  const apps = showsApps && !pending ? (made.data ?? []) : [];
  const items = showsItems && !pending ? loadedItems(list) : [];

  const next: NextPage<LibraryItem> =
    list.status === 'ready' ? list.next : { status: 'none' };

  const missing =
    open !== undefined &&
    showsItems &&
    library.settled &&
    query === q.trim() &&
    !items.some(({ id }) => id === open);

  const seek = useEffectEvent(() => {
    if (next.status === 'idle') {
      void next.load();
    }

    if (next.status === 'none') {
      visitWith({ item: undefined });
    }
  });

  useEffect(() => {
    if (missing) {
      seek();
    }
  }, [missing]);

  const appless =
    made.isSuccess && !made.isPlaceholderData && made.data.length === 0;

  const empty = (!showsItems || library.empty) && (!showsApps || appless);

  const shownApps = filter === 'app' ? apps : apps.slice(0, APP_PREVIEW);

  const clear = () => {
    setSearch('');
    visitWith({ filter: undefined, q: undefined });
  };

  const glide = items.length <= RESHELVE_LIMIT;

  const enter = useArrivals(items);

  return (
    <div className='min-h-0 flex-1 overflow-y-auto'>
      <Page className='@container'>
        <PageHeader
          description='Apps, images, and files from your chats.'
          title='Library'
        />
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <Pills
            label='Filter'
            onValueChange={setFilter}
            options={filters}
            value={filter}
          />
          <SearchField
            className='w-full sm:w-56'
            label='Search library'
            onChange={setSearch}
            placeholder='Search'
            value={search}
          />
        </div>
        {pending && <TileSkeletons className={grid} />}
        {showsApps && made.isLoadingError && (
          <LoadError onRetry={() => made.refetch()} subject='your apps' />
        )}
        {showsItems && list.status === 'failed' && (
          <LoadError onRetry={list.retry} subject='your library' />
        )}
        <LayoutScope>
          <div className='flex flex-col gap-8'>
            <AnimatePresence initial={false}>
              {apps.length > 0 && (
                <AppShelf
                  key='apps'
                  apps={shownApps}
                  onAll={
                    shownApps.length < apps.length
                      ? () => setFilter('app')
                      : undefined
                  }
                />
              )}
              {groupByPeriod(items).map(([title, group]) => (
                <Shelf
                  key={title}
                  enter={enter}
                  glide={glide}
                  items={group}
                  onOpen={openFile}
                  shared={grows && !stepped}
                  title={title}
                />
              ))}
              {empty && (
                <m.div key='empty' {...settle}>
                  <LibraryEmpty
                    filtered={query.length > 0 || filter !== 'all'}
                    onClear={clear}
                  />
                </m.div>
              )}
            </AnimatePresence>
          </div>
          {open !== undefined && (
            <Viewer
              grow={grows && !stepped}
              hasMore={next.status !== 'none'}
              id={open}
              items={items}
              onClose={closeFile}
              onLoadMore={async () =>
                next.status === 'none' ? items : next.load()
              }
              onOpen={(id) => {
                setStepped(true);
                void navigate({
                  replace: true,
                  search: (current) => ({
                    ...current,
                    item: current.item === open ? id : current.item,
                  }),
                  state: true,
                  to: '/library',
                });
              }}
            />
          )}
        </LayoutScope>
        {showsItems && <MorePages list={list} subject='more of your library' />}
      </Page>
    </div>
  );
}

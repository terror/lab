import { AppTile } from '@/components/library/app-tile';
import { Tile } from '@/components/library/library-tile';
import { Viewer } from '@/components/library/library-viewer';
import { LoadError } from '@/components/shared/load-error';
import { LoadMore } from '@/components/shared/load-more';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group';
import { LayoutScope } from '@/components/ui/layout-scope';
import { Page, PageHeader } from '@/components/ui/page';
import { Pills } from '@/components/ui/pills';
import { SectionHeading } from '@/components/ui/section-heading';
import { Skeleton } from '@/components/ui/skeleton';
import {
  type LibraryApp,
  type LibraryItem,
  type LibraryKind,
  librarySearchSchema,
  useLibraryApps,
  useLibrarySearch,
} from '@/lib/data/library';
import { type NextPage, loadedItems } from '@/lib/data/paged-list';
import { useMoment } from '@/lib/feel/moment';
import { fade, spring, stagger } from '@/lib/feel/motion';
import { emptyCopy } from '@/lib/feel/voice';
import { usePersistentState } from '@/lib/storage';
import { period } from '@/lib/time';
import { assertNever } from '@lab/server/assert';
import {
  Link,
  useNavigate,
  useSearch as useLocationSearch,
} from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { AnimatePresence, m, useIsPresent } from 'motion/react';
import { type ReactNode, useEffect, useEffectEvent, useState } from 'react';
import { z } from 'zod';

type Filter = 'all' | 'app' | LibraryKind;

const filters: { label: string; value: Filter }[] = [
  { label: 'All', value: 'all' },
  { label: 'Apps', value: 'app' },
  { label: 'Images', value: 'image' },
  { label: 'Files', value: 'file' },
];

const grid =
  'grid grid-cols-2 gap-2 @container @md:grid-cols-3 @xl:grid-cols-4';

const APP_PREVIEW = 4;

const RESHELVE_LIMIT = 60;

const seenSchema = z.string().optional();

const settle = {
  animate: {
    opacity: 1,
    transition: { ...fade.base, delay: fade.leave.duration },
  },
  exit: { opacity: 0, transition: fade.leave },
  initial: { opacity: 0 },
} as const;

const reshelve = {
  animate: { opacity: 1 },
  exit: { opacity: 0, transition: fade.leave },
  initial: { opacity: 0 },
  transition: { layout: spring.glide, opacity: fade.base },
} as const;

type Entrance = 'drop' | 'fade' | 'still';

function entrance(kind: Entrance, order: number) {
  const delay = Math.min(order, 5) * stagger;

  const entrances = {
    drop: {
      initial: { opacity: 0, y: -12 },
      transition: {
        layout: spring.glide,
        opacity: { ...fade.base, delay },
        y: { ...spring.lively, delay },
      },
    },
    fade: {},
    still: { initial: false as const },
  };

  return entrances[kind];
}

function Shelved({
  children,
  enter,
  glide,
  order,
}: {
  children: ReactNode;
  enter: Entrance;
  glide: boolean;
  order: number;
}) {
  const present = useIsPresent();

  return (
    <m.div
      className='grid'
      inert={!present}
      layout={glide && 'position'}
      {...reshelve}
      {...entrance(enter, order)}
      animate={{ opacity: 1, y: 0 }}
    >
      {children}
    </m.div>
  );
}

function Shelf({
  enter,
  glide,
  items,
  onOpen,
  shared,
  title,
}: {
  enter: (item: LibraryItem) => { kind: Entrance; order: number };
  glide: boolean;
  items: LibraryItem[];
  onOpen: (id: number) => void;
  shared: boolean;
  title: string;
}) {
  const present = useIsPresent();

  return (
    <m.section
      className='flex flex-col gap-2'
      inert={!present}
      layout={glide && 'position'}
      {...reshelve}
    >
      <SectionHeading>{title}</SectionHeading>
      <div className={grid}>
        <AnimatePresence>
          {items.map((item) => (
            <Shelved
              key={item.id}
              enter={enter(item).kind}
              glide={glide}
              order={enter(item).order}
            >
              <Tile
                item={item}
                layoutId={shared ? `library-${item.id}` : undefined}
                onOpen={() => onOpen(item.id)}
              />
            </Shelved>
          ))}
        </AnimatePresence>
      </div>
    </m.section>
  );
}

function AppShelf({ apps, onAll }: { apps: LibraryApp[]; onAll?: () => void }) {
  const present = useIsPresent();

  return (
    <m.section
      className='flex flex-col gap-2'
      inert={!present}
      layout='position'
      {...reshelve}
    >
      <SectionHeading
        actions={
          onAll && (
            <Button className='-mr-3' onClick={onAll} size='sm' variant='quiet'>
              Show all
            </Button>
          )
        }
      >
        Apps
      </SectionHeading>
      <div className={grid}>
        {apps.map((app) => (
          <AppTile key={`${app.conversationId}/${app.artifactId}`} app={app} />
        ))}
      </div>
    </m.section>
  );
}

function groupByPeriod(items: LibraryItem[]) {
  const now = new Date();

  const groups = new Map<string, LibraryItem[]>();

  for (const item of items) {
    const key = period(item.createdAt, now);

    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  return [...groups];
}

function LibraryEmpty({
  filtered,
  onClear,
}: {
  filtered: boolean;
  onClear: () => void;
}) {
  const emptyState = emptyCopy(filtered ? 'matches' : 'library');

  if (filtered) {
    return (
      <EmptyState
        action={
          <Button onClick={onClear} size='sm' variant='outline'>
            Show everything
          </Button>
        }
        {...emptyState}
      />
    );
  }

  return (
    <EmptyState
      action={
        <Button asChild size='sm' variant='outline'>
          <Link to='/'>Start a chat</Link>
        </Button>
      }
      {...emptyState}
    />
  );
}

function TileSkeletons() {
  return (
    <div aria-busy='true' className={grid}>
      {[0, 1, 2, 3].map((tile) => (
        <Skeleton key={tile} className='aspect-square h-auto rounded-xl' />
      ))}
    </div>
  );
}

function NextItems({ next }: { next: NextPage<LibraryItem> }) {
  switch (next.status) {
    case 'failed':
      return <LoadError onRetry={next.load} subject='more of your library' />;
    case 'idle':
      return <LoadMore onLoadMore={() => void next.load()} />;
    case 'loading':
    case 'none':
      return null;
    default:
      return assertNever(next);
  }
}

export function Library() {
  const {
    filter = 'all',
    item: open,
    q = '',
  } = librarySearchSchema.parse(useLocationSearch({ strict: false }));

  const navigate = useNavigate();

  const [stepped, setStepped] = useState(false);

  const visitWith = (change: z.output<typeof librarySearchSchema>) =>
    void navigate({
      replace: true,
      search: (current) => ({ ...current, ...change }),
      to: '/library',
    });

  const setFilter = (next: Filter) =>
    visitWith({ filter: next === 'all' ? undefined : next });

  const setOpen = (item: number | undefined) => {
    setStepped(false);
    visitWith({ item });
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

  const appless =
    made.isSuccess && !made.isPlaceholderData && made.data.length === 0;

  const empty = (!showsItems || library.empty) && (!showsApps || appless);

  const shownApps = filter === 'app' ? apps : apps.slice(0, APP_PREVIEW);

  const clear = () => {
    setSearch('');
    visitWith({ filter: undefined, q: undefined });
  };

  const glide = items.length <= RESHELVE_LIMIT;

  const drops = useMoment('places.fresh').on;

  const [seen, setSeen] = usePersistentState(
    'library-seen',
    seenSchema,
    undefined
  );

  const [visit] = useState(() => ({ since: seen, start: Date.now() }));

  const [arrived, setArrived] = useState(false);

  useEffect(() => {
    setSeen(new Date(visit.start).toISOString());
  }, [setSeen, visit.start]);

  const stocked = items.length > 0;

  useEffect(() => {
    if (!stocked) {
      return undefined;
    }

    const frame = requestAnimationFrame(() => setArrived(true));

    return () => cancelAnimationFrame(frame);
  }, [stocked]);

  const fresh = items
    .filter(
      ({ createdAt }) =>
        drops &&
        !arrived &&
        visit.since !== undefined &&
        createdAt > visit.since
    )
    .map(({ id }) => id);

  const enter = (item: LibraryItem) => {
    const order = fresh.indexOf(item.id);

    if (order >= 0) {
      return { kind: 'drop' as const, order };
    }

    return { kind: arrived ? ('fade' as const) : ('still' as const), order: 0 };
  };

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
          <InputGroup className='w-full sm:w-56'>
            <InputGroupAddon>
              <Search aria-hidden='true' />
            </InputGroupAddon>
            <InputGroupInput
              aria-label='Search library'
              onChange={(event) => setSearch(event.target.value)}
              placeholder='Search'
              value={search}
            />
          </InputGroup>
        </div>
        {pending && <TileSkeletons />}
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
                  onOpen={setOpen}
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
              onClose={() => setOpen(undefined)}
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
                  to: '/library',
                });
              }}
            />
          )}
        </LayoutScope>
        {showsItems && <NextItems next={next} />}
      </Page>
    </div>
  );
}

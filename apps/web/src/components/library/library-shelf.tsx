import { AppTile } from '@/components/library/app-tile';
import { Tile } from '@/components/library/library-tile';
import { Button } from '@/components/ui/button';
import { SectionHeading } from '@/components/ui/section-heading';
import type { LibraryApp, LibraryItem } from '@/lib/data/library';
import { fade, spring, stagger } from '@/lib/feel/motion';
import { AnimatePresence, m, useIsPresent } from 'motion/react';
import type { ReactNode } from 'react';

export const grid =
  'grid grid-cols-2 gap-2 @container @md:grid-cols-3 @xl:grid-cols-4';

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

export function Shelf({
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

export function AppShelf({
  apps,
  onAll,
}: {
  apps: LibraryApp[];
  onAll?: () => void;
}) {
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

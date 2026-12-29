import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group';
import { Pills } from '@/components/ui/pills';
import { SectionHeading } from '@/components/ui/section-heading';
import {
  type MemoryState,
  type SavedMemory,
  newestFirst,
} from '@/lib/data/memory';
import {
  type MemoryView,
  groupMemories,
  matchNote,
  searchMemories,
} from '@/lib/data/memory-groups';
import { emptyCopy } from '@/lib/feel/voice';
import { plural } from '@/lib/format';
import { Search } from 'lucide-react';
import { useState } from 'react';

import { type EditMemory, MemoryList } from './memory-list';
import { TidiedLine, TidiedMemories } from './memory-tidied';

const FIRST = 'first';

const TOOLBAR_FROM = 9;

const views: { label: string; value: MemoryView }[] = [
  { label: 'All', value: 'all' },
  { label: 'Every chat', value: 'every' },
  { label: 'Projects', value: 'projects' },
];

function land(section: HTMLElement | null) {
  section?.scrollIntoView({ block: 'nearest' });
  section?.focus({ preventScroll: true });
}

function ShowAll({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <Button
      aria-label={`Show all in ${name}`}
      className='-mr-2.5'
      onClick={onClick}
      size='sm'
      variant='quiet'
    >
      Show all
    </Button>
  );
}

export function MemoryBrowser({
  onEdit,
  state: { memories, merges },
}: {
  onEdit: EditMemory;
  state: Pick<MemoryState, 'memories' | 'merges'>;
}) {
  const [chosen, setChosen] = useState<MemoryView>('all');
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<string>();

  const stale = memories.filter((memory) => memory.stale);

  const tidied = merges.length + stale.length > 0;

  const view = chosen === 'tidied' && !tidied ? 'all' : chosen;

  const searching = query.trim() !== '';

  const toolbar =
    memories.length >= TOOLBAR_FROM || view !== 'all' || searching;

  const { groups, rest } = groupMemories(
    newestFirst(searchMemories(memories, query)),
    { view, whole: searching || !toolbar }
  );

  const [next] = rest;

  const show = (chosenView: MemoryView, section?: string) => {
    setChosen(chosenView);
    setTarget(section);
  };

  const notesOf = (memory: SavedMemory) => {
    const note = matchNote(memory, query);

    return note === undefined ? [] : [note];
  };

  const showAll = (all: MemoryView, id: string) =>
    show(all, all === 'projects' ? id : FIRST);

  if (memories.length === 0) {
    return <EmptyState {...emptyCopy('memory')} />;
  }

  return (
    <div className='flex flex-col gap-6'>
      {(toolbar || tidied) && (
        <div className='flex flex-col gap-2'>
          {toolbar && (
            <div className='flex flex-wrap items-center justify-between gap-3'>
              <Pills
                className='-ml-3'
                label='Filter'
                onValueChange={show}
                options={views}
                value={view}
              />
              <InputGroup className='w-full sm:w-56'>
                <InputGroupAddon>
                  <Search aria-hidden='true' />
                </InputGroupAddon>
                <InputGroupInput
                  aria-label='Search memories'
                  onChange={(event) => {
                    setQuery(event.target.value);
                    show(view === 'tidied' ? 'all' : view);
                  }}
                  placeholder='Search'
                  value={query}
                />
              </InputGroup>
            </div>
          )}
          {tidied && (
            <TidiedLine
              merges={merges}
              onToggle={() => {
                setQuery('');
                show(view === 'tidied' ? 'all' : 'tidied');
              }}
              open={view === 'tidied'}
              stale={stale.length}
            />
          )}
        </div>
      )}
      <div className='flex flex-col gap-8'>
        {view === 'tidied' ? (
          <TidiedMemories
            memories={memories}
            merges={merges}
            onEdit={onEdit}
            stale={newestFirst(stale)}
          />
        ) : (
          groups.map(({ all, id, memories: shown, title }, index) => (
            <section
              key={id}
              className='flex scroll-mt-6 flex-col gap-2 outline-none'
              ref={
                target === id || (target === FIRST && index === 0)
                  ? land
                  : undefined
              }
              tabIndex={-1}
            >
              <SectionHeading
                actions={
                  all && (
                    <ShowAll name={title} onClick={() => showAll(all, id)} />
                  )
                }
              >
                {title}
              </SectionHeading>
              <MemoryList memories={shown} notesOf={notesOf} onEdit={onEdit} />
            </section>
          ))
        )}
        {view !== 'tidied' && next && (
          <SectionHeading
            actions={
              <ShowAll
                name='projects'
                onClick={() => showAll('projects', next.id)}
              />
            }
          >
            {plural(rest.length, 'more project')}
          </SectionHeading>
        )}
        {view !== 'tidied' && groups.length === 0 && !searching && (
          <EmptyState
            {...emptyCopy(view === 'projects' ? 'projectMemories' : 'memory')}
          />
        )}
        {groups.length === 0 && searching && (
          <EmptyState
            action={
              <Button
                onClick={() => {
                  setQuery('');
                  show('all');
                }}
                size='sm'
                variant='outline'
              >
                Show everything
              </Button>
            }
            {...emptyCopy('matches')}
          />
        )}
      </div>
    </div>
  );
}

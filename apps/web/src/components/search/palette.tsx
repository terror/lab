import { RetryButton } from '@/components/shared/load-error';
import {
  Command,
  CommandGroup,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Kbd, Keys } from '@/components/ui/kbd';
import { Pills } from '@/components/ui/pills';
import { composing } from '@/lib/composing';
import { addToDraft, useDraft } from '@/lib/data/drafts';
import { useChatModel } from '@/lib/data/models';
import {
  type SearchScope,
  matches,
  matchesWords,
  previewRows,
  searchScopes,
} from '@/lib/data/search';
import { useStartChat } from '@/lib/data/start-chat';
import { notify } from '@/lib/feel/notify';
import { useOnline } from '@/lib/online';
import { Command as CommandPrimitive } from 'cmdk';
import { MessageSquarePlus, Search } from 'lucide-react';
import {
  type KeyboardEvent,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useState,
} from 'react';

import { useIdleGroups } from './idle-groups';
import { useActions } from './palette-actions';
import { Group, ResultRow } from './result-group';
import { type Row, useResultGroups } from './search-results';

function Footer({ ask, scope }: { ask: boolean; scope: boolean }) {
  const hints: [string[], string, boolean][] = [
    [['↑', '↓'], 'navigate', true],
    [['↵'], 'open', true],
    [['⇥'], 'scope', scope],
    [['⌘', '↵'], 'ask Lab', ask],
    [['esc'], 'close', true],
  ];

  return (
    <div className='flex h-9 items-center gap-4 border-t px-4 text-xs text-muted-foreground pointer-coarse:hidden'>
      {hints
        .filter(([, , shown]) => shown)
        .map(([keys, label]) => (
          <span key={label} className='flex items-center gap-1.5'>
            <Keys keys={keys} />
            {label}
          </span>
        ))}
    </div>
  );
}

type Choice =
  | { key?: string; kind: 'browsing' }
  | { key?: string; kind: 'opening'; query: string };

export function Palette({
  drafted,
  onDone,
  onNewChat,
  onNewProject,
  onTry,
  open,
}: {
  drafted: boolean;
  onDone: () => void;
  onNewChat: () => void;
  onNewProject: () => void;
  onTry: (prompt: string) => void;
  open: boolean;
}) {
  const [model] = useChatModel();
  const [tryable] = useState(!drafted);

  const [, setDraft] = useDraft('new');
  const online = useOnline();
  const start = useStartChat();

  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<SearchScope | 'all'>('all');
  const [choice, setChoice] = useState<Choice>({ kind: 'browsing' });

  const query = useDeferredValue(search.trim());

  const { failed, outdated, pending, retry, ...results } = useResultGroups(
    query,
    onDone
  );

  const actions = useActions({ onDone, onNewChat, onNewProject });

  const groups: Record<SearchScope, Row[]> = {
    ...results.groups,
    actions: actions.filter(
      ({ title, words }) => matches(title, query) || matchesWords(words, query)
    ),
  };

  const idle = useIdleGroups({
    actions,
    onDone,
    onTry: tryable ? onTry : undefined,
  });

  const found = searchScopes.filter(({ id }) => groups[id].length > 0);

  const shown = found.filter(({ id }) => scope === 'all' || scope === id);

  const sections = shown.map(({ id, label }) => {
    return { ...previewRows(groups[id], scope !== 'all'), id, label };
  });

  const idleRows = query ? [] : idle.groups.flatMap(({ rows }) => rows);

  const keys = [
    ...idleRows.map(({ key }) => key),
    ...sections.flatMap(({ hidden, id, rows }) => [
      ...rows.map(({ key }) => key),
      ...(hidden > 0 ? [`more-${id}`] : []),
    ]),
    ...(query ? ['ask'] : []),
  ];

  const current = keys.find((key) => key === choice.key) ?? keys[0] ?? '';

  const highlighted = sections.find(({ rows }) =>
    rows.some(({ key }) => key === current)
  );

  const unanswered = highlighted
    ? outdated(highlighted.id)
    : query !== '' && pending && choice.key === undefined;

  const arriving = query === '' && idle.loading && choice.key === undefined;

  const settling = query !== search.trim() || unanswered || arriving;

  const visible: (SearchScope | 'all')[] = [
    'all',
    ...found.map(({ id }) => id),
  ];

  const scoped = visible.length > 1;

  const searchFailed = query !== '' && failed;

  const unmatched = query !== '' && !scoped && !pending && !failed;

  const ask = () => {
    const content = search.trim();

    if (!content) {
      return;
    }

    onDone();

    if (!online) {
      notify('You’re offline. Lab will send this when you’re back.');
    }

    start
      .mutateAsync({ attachments: [], content, model })
      .catch(() => setDraft((draft) => addToDraft(draft, content)));
  };

  const openHighlighted = useEffectEvent(() => {
    const row = [...idleRows, ...(highlighted?.rows ?? [])].find(
      ({ key }) => key === current
    );

    if (row) {
      row.onSelect();
    } else {
      ask();
    }
  });

  if (!open && choice.kind === 'opening') {
    setChoice({ kind: 'browsing' });
  }

  const answered =
    choice.kind === 'opening' && choice.query === query && !settling && !failed;

  useEffect(() => {
    if (answered) {
      openHighlighted();
    }
  }, [answered]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (composing(event)) {
      return;
    }

    const command = event.metaKey || event.ctrlKey;

    if (event.key === 'Enter' && command) {
      event.preventDefault();
      ask();
    }

    if (event.key === 'Enter' && !command && settling) {
      event.preventDefault();
      setChoice({ key: choice.key, kind: 'opening', query: search.trim() });
    }

    if (event.key === 'Tab' && query && scoped) {
      event.preventDefault();

      setChoice({ kind: 'browsing' });

      const index = visible.indexOf(scope);
      const step = event.shiftKey ? -1 : 1;

      setScope(
        visible[(index + step + visible.length) % visible.length] ?? 'all'
      );
    }
  };

  return (
    <Command
      label='Search Lab'
      onKeyDown={onKeyDown}
      onValueChange={(key) => {
        if (key !== current) {
          setChoice({ key, kind: 'browsing' });
        }
      }}
      shouldFilter={false}
      value={current}
    >
      <div className='flex h-12 items-center gap-3 px-4'>
        <Search aria-hidden='true' className='size-4 text-muted-foreground' />
        <CommandPrimitive.Input
          className='flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground'
          onValueChange={(value) => {
            setSearch(value);
            setScope('all');
            setChoice({ kind: 'browsing' });
          }}
          placeholder='Search Lab'
          value={search}
        />
      </div>
      <div className='h-px bg-border' />
      {scoped && (
        <Pills
          className='overflow-x-auto px-2.5 py-1.5'
          label='Scope'
          onValueChange={setScope}
          options={[
            {
              count: found.reduce((sum, { id }) => sum + groups[id].length, 0),
              label: 'All',
              value: 'all',
            },
            ...found.map(({ id, label }) => ({
              count: groups[id].length,
              label,
              value: id,
            })),
          ]}
          value={scope}
        />
      )}
      {searchFailed && (
        <div className='flex items-center justify-between gap-2 pt-2 pr-2.5 pl-5'>
          <p className='truncate text-sm text-muted-foreground'>
            Couldn’t search for “{query}”.
          </p>
          <RetryButton
            onKeyDown={(event) => event.stopPropagation()}
            onRetry={retry}
            variant='quiet'
          />
        </div>
      )}
      {unmatched && (
        <p className='truncate px-5 pt-3 pb-1 text-sm text-muted-foreground'>
          No matches for “{query}”.
        </p>
      )}
      <CommandList className='max-h-96 px-1.5 pb-1.5'>
        {!query &&
          idle.groups.map(({ heading, rows }) => (
            <Group key={heading} heading={heading} rows={rows} />
          ))}
        {sections.map(({ hidden, id, label, rows }) => (
          <CommandGroup key={id} heading={label}>
            {rows.map((row) => (
              <ResultRow key={row.key} row={row} />
            ))}
            {hidden > 0 && (
              <CommandItem
                className='rounded-lg px-2.5 pl-9 text-xs text-muted-foreground'
                onSelect={() => setScope(id)}
                value={`more-${id}`}
              >
                {`${hidden} more ${label.toLowerCase()}`}
                <Kbd
                  className='ml-auto pointer-coarse:hidden'
                  data-slot='command-shortcut'
                >
                  ⇥
                </Kbd>
              </CommandItem>
            )}
          </CommandGroup>
        ))}
        {query && (
          <CommandGroup>
            <CommandItem
              className='gap-2.5 rounded-lg px-2.5 py-2'
              onSelect={ask}
              value='ask'
            >
              <MessageSquarePlus
                aria-hidden='true'
                className='text-muted-foreground'
              />
              <span className='truncate'>
                Ask Lab about <span className='font-semibold'>“{query}”</span>
              </span>
              <span
                className='ml-auto pointer-coarse:hidden'
                data-slot='command-shortcut'
              >
                <Keys keys={['⌘', '↵']} />
              </span>
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
      <Footer ask={query !== ''} scope={scoped} />
    </Command>
  );
}

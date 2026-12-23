import {
  currentLevel,
  hasLevels,
  levelLabels,
  type LevelOption,
  levelOptions,
  type Picker,
  same,
  switchModel,
  withLevel,
} from '@/components/composer/model-options';
import { ProviderLogo } from '@/components/shared/provider-logo';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandGroup,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { newestModels } from '@/lib/data/model-families';
import type { Model, ModelChoice } from '@/lib/data/models';
import { useAdmin } from '@/lib/data/profile';
import { cn } from '@/lib/utils';
import { Link } from '@tanstack/react-router';
import { Command as CommandPrimitive } from 'cmdk';
import { Check, Search, Star } from 'lucide-react';
import { RadioGroup, Toolbar } from 'radix-ui';
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useRef,
  useState,
} from 'react';

const FAVORITES = 'favorites';

const MORE = 'more';

function modelKey({ id, provider }: Pick<Model, 'id' | 'provider'>) {
  return `${provider}:${id}`;
}

function plainArrow(event: KeyboardEvent, key: 'ArrowLeft' | 'ArrowRight') {
  return (
    event.key === key &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey
  );
}

function RailButton({
  children,
  label,
  onSelect,
  selected,
}: {
  children: ReactNode;
  label: string;
  onSelect: () => void;
  selected: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Toolbar.Button
          aria-label={label}
          aria-pressed={selected}
          className='flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground focus-ring-inset transition-colors hover:bg-muted hover:text-foreground aria-pressed:bg-muted aria-pressed:text-foreground aria-pressed:*:text-foreground'
          onClick={onSelect}
          type='button'
        >
          {children}
        </Toolbar.Button>
      </TooltipTrigger>
      <TooltipContent side='left' sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

function Rail({
  menu,
  onSelect,
  onSearch,
  ref,
  tab,
}: {
  menu: Picker['menu'];
  onSelect: (tab: string) => void;
  onSearch: () => void;
  ref: RefObject<HTMLDivElement | null>;
  tab: string | undefined;
}) {
  const providers = new Map(
    menu.options.map(({ provider, providerName }) => [provider, providerName])
  );

  return (
    <Toolbar.Root
      ref={ref}
      aria-label='Providers'
      className='no-scrollbar flex shrink-0 flex-col gap-1 overflow-y-auto border-r p-1'
      onKeyDown={(event) => {
        if (plainArrow(event, 'ArrowRight')) {
          event.preventDefault();
          onSearch();
        }
      }}
      orientation='vertical'
    >
      <RailButton
        label='Favorites'
        onSelect={() => onSelect(FAVORITES)}
        selected={tab === FAVORITES}
      >
        <Star aria-hidden='true' className='size-4.5 fill-current' />
      </RailButton>
      {[...providers].map(([id, name]) => (
        <RailButton
          key={id}
          label={name}
          onSelect={() => onSelect(id)}
          selected={tab === id}
        >
          <ProviderLogo id={id} name={name} size='bare' />
        </RailButton>
      ))}
    </Toolbar.Root>
  );
}

function ModelRow({
  current,
  favorite,
  model,
  onFavorite,
  onSelect,
}: {
  current: boolean;
  favorite: boolean;
  model: Model;
  onFavorite: () => void;
  onSelect: () => void;
}) {
  return (
    <CommandItem
      aria-current={current ? 'true' : undefined}
      aria-label={model.name}
      onSelect={onSelect}
      value={modelKey(model)}
    >
      <ProviderLogo id={model.provider} name={model.providerName} size='sm' />
      <span className='min-w-0 truncate'>{model.name}</span>
      {current && <Check aria-hidden='true' className='size-4' />}
      <CommandShortcut className='flex'>
        <Button
          aria-label={
            favorite ? `Unfavorite ${model.name}` : `Favorite ${model.name}`
          }
          aria-pressed={favorite}
          className={cn(
            'size-5',
            !favorite &&
              'hover-reveal group-data-selected/command-item:opacity-100'
          )}
          onClick={(event) => {
            event.stopPropagation();
            onFavorite();
          }}
          size='icon-xs'
          tabIndex={-1}
          type='button'
          variant='quiet'
        >
          <Star
            aria-hidden='true'
            className={cn('size-3.5', favorite && 'fill-current')}
          />
        </Button>
      </CommandShortcut>
    </CommandItem>
  );
}

function Levels({
  choice,
  model,
  onChoose,
  onSearch,
  ref,
}: {
  choice: ModelChoice | undefined;
  model: Model | undefined;
  onChoose: (level: LevelOption) => void;
  onSearch: () => void;
  ref: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className='flex w-52 shrink-0 flex-col border-l'>
      <div className='flex h-10 shrink-0 items-center gap-2 border-b px-3 text-sm'>
        <span className='text-muted-foreground'>Thinking</span>
        <span className='ml-auto truncate text-xs text-muted-foreground'>
          {model?.name}
        </span>
      </div>
      {model && hasLevels(model) ? (
        <RadioGroup.Root
          ref={ref}
          aria-label={`Thinking for ${model.name}`}
          className='no-scrollbar flex min-h-0 flex-col gap-0.5 overflow-y-auto p-1'
          onKeyDown={(event) => {
            if (plainArrow(event, 'ArrowLeft')) {
              event.preventDefault();
              onSearch();
            }
          }}
          onValueChange={(next) => {
            const level = levelOptions(model).find(
              (candidate) => candidate === next
            );

            if (level) {
              onChoose(level);
            }
          }}
          orientation='vertical'
          value={currentLevel(model, choice)}
        >
          {levelOptions(model).map((level) => (
            <RadioGroup.Item
              key={level}
              className='flex shrink-0 cursor-pointer items-center justify-between rounded-sm px-2 py-1.5 text-left text-sm focus-ring-inset hover:bg-muted'
              value={level}
            >
              {levelLabels[level]}
              <RadioGroup.Indicator>
                <Check aria-hidden='true' className='size-4' />
              </RadioGroup.Indicator>
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      ) : (
        <p className='px-3 py-2.5 text-sm text-muted-foreground'>
          No thinking levels
        </p>
      )}
    </div>
  );
}

function Footer({
  action,
  onAction,
  onClose,
}: {
  action: string | undefined;
  onAction: () => void;
  onClose: () => void;
}) {
  const admin = useAdmin();

  if (!admin && !action) {
    return null;
  }

  return (
    <div className='flex items-center justify-between gap-2 border-t p-1.5'>
      {admin && (
        <Button asChild size='sm' variant='quiet'>
          <Link
            onClick={onClose}
            search={{ section: 'providers' }}
            to='/settings'
          >
            Manage providers…
          </Link>
        </Button>
      )}
      {action && (
        <Button className='ml-auto' onClick={onAction} size='sm' type='button'>
          {action}
        </Button>
      )}
    </div>
  );
}

export function ModelPanel({
  action,
  menu,
  onClose,
  value,
}: Omit<Picker, 'trigger'> & {
  action: string | undefined;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const [expanded, setExpanded] = useState(false);
  const [highlighted, setHighlighted] = useState('');
  const [recent] = useState(menu.recentModels);

  const [tab, setTab] = useState(
    menu.favoriteModels.length > 0
      ? FAVORITES
      : (menu.current?.provider ?? menu.options[0]?.provider ?? FAVORITES)
  );

  const levels = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  const choice = action ? draft : value;
  const current = menu.find(choice);

  const choose = action ? setDraft : menu.select;

  const provided = menu.options.filter(({ provider }) => provider === tab);
  const newest = newestModels(provided);

  const recommended = provided.filter(
    (model) =>
      model === current || menu.favorite(model) || newest.includes(model)
  );

  const folds =
    !menu.searching &&
    tab !== FAVORITES &&
    recommended.length < provided.length;

  const browse = () => {
    if (tab !== FAVORITES) {
      return [{ models: expanded ? provided : recommended, title: undefined }];
    }

    return [
      { models: menu.favoriteModels, title: 'Favorites' },
      {
        models: recent.filter((model) => !menu.favorite(model)),
        title: 'Recent',
      },
    ].filter(({ models }) => models.length > 0);
  };

  const sections = menu.searching ? menu.sections : browse();

  const shown = sections.flatMap(({ models }) => models);

  const keys = [...shown.map(modelKey), ...(folds ? [MORE] : [])];

  const start =
    current && shown.includes(current) ? modelKey(current) : keys[0];

  const focusSearch = () => search.current?.focus();

  const pick = (model: Model) => {
    if (!action && current && same(model, current)) {
      onClose();
      return;
    }

    choose(switchModel(model, current, choice));
  };

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const { selectionStart, value: text } = event.currentTarget;

    if (plainArrow(event, 'ArrowLeft') && text === '') {
      event.preventDefault();

      const selected = rail.current?.querySelector<HTMLElement>(
        '[aria-pressed=true]'
      );

      (selected ?? rail.current?.querySelector('button'))?.focus();
    }

    if (plainArrow(event, 'ArrowRight') && selectionStart === text.length) {
      event.preventDefault();

      levels.current
        ?.querySelector<HTMLElement>('[data-state=checked]')
        ?.focus();
    }
  };

  return (
    <>
      <div className='flex h-80 min-h-0 shrink'>
        <Rail
          ref={rail}
          menu={menu}
          onSearch={focusSearch}
          onSelect={(next) => {
            setTab(next);
            setExpanded(false);
            menu.setSearch('');
          }}
          tab={menu.searching ? undefined : tab}
        />
        <Command
          className='w-72 min-w-0 shrink rounded-none! bg-transparent p-0'
          label='Search models'
          onValueChange={setHighlighted}
          shouldFilter={false}
          value={keys.includes(highlighted) ? highlighted : (start ?? '')}
        >
          <div className='flex h-10 shrink-0 items-center gap-2 border-b px-3'>
            <Search
              aria-hidden='true'
              className='size-4 shrink-0 text-muted-foreground'
            />
            <CommandPrimitive.Input
              ref={search}
              className='w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground'
              data-autofocus
              onKeyDown={onSearchKeyDown}
              onValueChange={(next) => {
                setHighlighted('');
                menu.setSearch(next);
              }}
              placeholder='Search models…'
              value={menu.search}
            />
          </div>
          <CommandList className='max-h-none flex-1'>
            {shown.length === 0 && (
              <p className='px-3 py-6 text-center text-sm text-muted-foreground'>
                {menu.searching ? 'No models found' : 'No favorites yet'}
              </p>
            )}
            {sections.map(({ models, title }) => (
              <CommandGroup key={title ?? tab} heading={title}>
                {models.map((model) => (
                  <ModelRow
                    key={modelKey(model)}
                    current={model === current}
                    favorite={menu.favorite(model)}
                    model={model}
                    onFavorite={() => menu.toggleFavorite(model)}
                    onSelect={() => pick(model)}
                  />
                ))}
                {folds && (
                  <CommandItem
                    className='text-muted-foreground'
                    onSelect={() => setExpanded(!expanded)}
                    value={MORE}
                  >
                    {expanded ? 'Show less' : 'Show more'}
                  </CommandItem>
                )}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
        <Levels
          ref={levels}
          choice={choice}
          model={current}
          onChoose={(level) => current && choose(withLevel(current, level))}
          onSearch={focusSearch}
        />
      </div>
      <Footer
        action={action}
        onAction={() => {
          if (draft) {
            menu.select(draft);
          }

          onClose();
        }}
        onClose={onClose}
      />
    </>
  );
}

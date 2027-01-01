import { Button } from '@/components/ui/button';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Keys } from '@/components/ui/kbd';
import { useAfterClose } from '@/components/ui/use-after-close';
import { shortcutCommand } from '@/lib/shortcuts';
import { useNavigate } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';

import { type Place, excerpt, find, placesIn } from './finding';
import { docs } from './pages';

const places = docs.sections.flatMap(({ pages }) => pages.flatMap(placesIn));

function Result({
  onOpen,
  place,
  query,
}: {
  onOpen: (place: Place) => void;
  place: Place;
  query: string;
}) {
  const { anchor, page, text, title } = place;

  return (
    <CommandItem
      onSelect={() => onOpen(place)}
      value={`${page.path}#${anchor ?? ''}`}
    >
      <span className='min-w-0 flex-1'>
        <span className='flex items-baseline gap-2'>
          <span className='truncate font-medium'>{title}</span>
          {anchor !== undefined && (
            <span className='shrink-0 text-xs text-muted-foreground'>
              {page.title}
            </span>
          )}
        </span>
        <span className='block truncate text-muted-foreground'>
          {excerpt(text, query)}
        </span>
      </span>
    </CommandItem>
  );
}

export function DocsSearch() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { afterClose, onCloseAutoFocus } = useAfterClose();

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (shortcutCommand(event, {}) === 'search') {
        event.preventDefault();
        setOpen(true);
      }
    };

    window.addEventListener('keydown', press);

    return () => window.removeEventListener('keydown', press);
  }, []);

  const go = ({ anchor, page }: Place) => {
    afterClose(
      () =>
        void navigate({
          hash: anchor,
          params: { _splat: page.path },
          to: '/docs/$',
        })
    );

    setOpen(false);
    setQuery('');
  };

  return (
    <>
      <Button
        className='h-11 gap-2.5 px-4 text-base font-normal text-muted-foreground'
        onClick={() => setOpen(true)}
        variant='ghost'
      >
        <Search aria-hidden='true' className='size-4.5' />
        Search
        <span aria-hidden='true' className='pointer-coarse:hidden'>
          <Keys keys={['⌘', 'K']} />
        </span>
      </Button>
      <CommandDialog
        className='top-24 sm:max-w-xl'
        description='Find a page or a part of one.'
        onCloseAutoFocus={onCloseAutoFocus}
        onOpenChange={setOpen}
        open={open}
        title='Search the documentation'
      >
        <Command label='Search the documentation' shouldFilter={false}>
          <CommandInput
            onValueChange={setQuery}
            placeholder='What do you want to do?'
            value={query}
          />
          <CommandList className='max-h-96'>
            {query.trim() === '' ? (
              docs.sections.map(({ name, pages }) => (
                <CommandGroup key={name} heading={name}>
                  {pages.map((page) => (
                    <CommandItem
                      key={page.path}
                      onSelect={() => go({ page, text: '', title: page.title })}
                      value={page.path}
                    >
                      {page.title}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))
            ) : (
              <>
                <CommandEmpty>
                  Nothing about that yet. Try another word.
                </CommandEmpty>
                <CommandGroup>
                  {find(places, query).map((place) => (
                    <Result
                      key={`${place.page.path}#${place.anchor}`}
                      onOpen={go}
                      place={place}
                      query={query}
                    />
                  ))}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}

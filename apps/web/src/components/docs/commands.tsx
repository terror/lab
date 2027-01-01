import { SearchField } from '@/components/ui/search-field';
import { useState } from 'react';

import { Fold } from './fold';

type Group = { name: string; source: string };

function groupsOf(source: string): Group[] {
  return source
    .split(/^## /m)
    .slice(1)
    .map((group) => {
      const end = group.indexOf('\n');

      return { name: group.slice(0, end), source: group.slice(end) };
    });
}

export function matching(source: string, query: string): Group[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);

  return groupsOf(source).flatMap(({ name, source: group }) => {
    const [head, rule, ...rows] = group
      .split('\n')
      .filter((line) => line.startsWith('|'));

    const found = rows.filter((row) => {
      const text = `${name} ${row}`.toLowerCase();

      return words.every((word) => text.includes(word));
    });

    return found.length > 0
      ? [{ name, source: [head, rule, ...found].join('\n') }]
      : [];
  });
}

export function Commands({ open, source }: { open: string; source: string }) {
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  const groups = searching ? matching(source, query) : groupsOf(source);

  return (
    <div className='max-sm:[&_:is(table,tbody,tr,td)]:block max-sm:[&_td+td]:pt-0! max-sm:[&_thead]:hidden'>
      <SearchField
        className='mb-6'
        label='Find a command'
        onChange={setQuery}
        placeholder='What do you want to do?'
        value={query}
      />
      {groups.map((group) => (
        <Fold
          key={group.name}
          {...group}
          open={searching || group.name === open}
        />
      ))}
      <p aria-live='polite' className='text-muted-foreground'>
        {groups.length === 0 && 'No command does that. Try another word.'}
      </p>
    </div>
  );
}

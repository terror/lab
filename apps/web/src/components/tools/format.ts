import { plural } from '@/lib/format';

import type { Title, Words } from './types';

export function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function field(value: unknown, key: string) {
  return typeof value === 'object' && value !== null && key in value
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

export function counted(value: number | undefined, noun: string) {
  return value === undefined ? undefined : plural(value, noun);
}

export function quoted(value: unknown) {
  const content = text(value);

  return content ? ` for “${content}”` : '';
}

export function parse(args: string) {
  try {
    const value: unknown = JSON.parse(args);

    return typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function worded<View>(words: Words<View>, view: View) {
  return typeof words === 'string' ? words : words(view);
}

export function pathTitle(
  running: string,
  done: string
): Title<{ args: { path: unknown } }> {
  return {
    done: ({ args }) => [done, text(args.path)].filter(Boolean).join(' '),
    running,
  };
}

export function namedTitle<View>(
  name: (view: View) => string | undefined,
  {
    named = (value) => `“${value}”`,
    unnamed,
  }: { named?: (value: string) => string; unnamed: string }
) {
  return (running: string, done: string): Title<View> => ({
    done: (view) => {
      const value = text(name(view));

      return `${done} ${value ? named(value) : unnamed}`;
    },
    running,
  });
}

const bases: Record<string, string> = {
  Adding: 'add',
  Arranging: 'arrange',
  Asking: 'ask',
  Building: 'build',
  Changing: 'change',
  Checking: 'check',
  Connecting: 'connect',
  Copying: 'copy',
  Creating: 'create',
  Delegating: 'delegate',
  Deleting: 'delete',
  Disconnecting: 'disconnect',
  Editing: 'edit',
  Emptying: 'empty',
  Finding: 'find',
  Forgetting: 'forget',
  Forking: 'fork',
  Listing: 'list',
  Looking: 'look',
  Moving: 'move',
  Pinning: 'pin',
  Reading: 'read',
  Removing: 'remove',
  Renaming: 'rename',
  Restoring: 'restore',
  Running: 'run',
  Saving: 'save',
  Scheduling: 'schedule',
  Searching: 'search',
  Sharing: 'share',
  Showing: 'show',
  Unpinning: 'unpin',
  Updating: 'update',
  Using: 'use',
  Writing: 'write',
};

function plain(active: string) {
  const [verb = '', ...rest] = active.split(' ');

  const base = bases[verb];

  return base && [base, ...rest].join(' ');
}

export function declinedTitle(active: string) {
  const action = plain(active);

  return action ? `Didn’t ${action}` : `${active} declined`;
}

export function failedTitle(active: string) {
  const action = plain(active);

  return action ? `Couldn’t ${action}` : `${active} failed`;
}

export function seconds(ms: number | undefined) {
  return ms === undefined ? undefined : `${(ms / 1_000).toFixed(1)}s`;
}

export function readRange({
  end,
  start,
  total,
}: { end?: number; start?: number; total?: number } = {}) {
  if (start === undefined || end === undefined || total === undefined) {
    return undefined;
  }

  if (start === 0 && end === total) {
    return plural(total, 'character');
  }

  return `characters ${start}–${end} of ${total}`;
}

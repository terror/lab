export const searchScopes = [
  { id: 'pages', label: 'Go to' },
  { id: 'chats', label: 'Chats' },
  { id: 'projects', label: 'Projects' },
  { id: 'apps', label: 'Apps' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'files', label: 'Files' },
  { id: 'actions', label: 'Actions' },
  { id: 'settings', label: 'Settings' },
] as const;

export type SearchScope = (typeof searchScopes)[number]['id'];

const PREVIEW = 3;

export function matches(text: string, query: string) {
  return query !== '' && text.toLowerCase().includes(query.toLowerCase());
}

export function matchesWords(phrases: readonly string[], query: string) {
  return (
    query !== '' &&
    phrases.some((phrase) => ` ${phrase}`.includes(` ${query.toLowerCase()}`))
  );
}

export function previewRows<T>(rows: T[], expanded: boolean) {
  const shown =
    !expanded && rows.length > PREVIEW + 1 ? rows.slice(0, PREVIEW) : rows;

  return { hidden: rows.length - shown.length, rows: shown };
}

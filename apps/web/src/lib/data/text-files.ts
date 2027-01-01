import { queryOptions } from '@tanstack/react-query';

import { loadFile } from './client';
import { uploadUrl } from './uploads';

export const MAX_TEXT_BYTES = 1_000_000;

type TextFormat =
  | { kind: 'code'; language: string }
  | { kind: 'markdown' }
  | { kind: 'plain' }
  | { kind: 'table' };

const languages: Record<string, string> = {
  bash: 'bash',
  c: 'c',
  cpp: 'cpp',
  cs: 'csharp',
  css: 'css',
  diff: 'diff',
  go: 'go',
  h: 'c',
  html: 'html',
  java: 'java',
  js: 'javascript',
  json: 'json',
  jsx: 'jsx',
  kt: 'kotlin',
  lua: 'lua',
  php: 'php',
  py: 'python',
  rb: 'ruby',
  rs: 'rust',
  sh: 'bash',
  sql: 'sql',
  swift: 'swift',
  toml: 'toml',
  ts: 'typescript',
  tsx: 'tsx',
  xml: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
};

export function extensionOf(language: string) {
  if (Object.hasOwn(languages, language)) {
    return language;
  }

  return Object.keys(languages).find(
    (extension) => languages[extension] === language
  );
}

export function textFormat(name: string): TextFormat | undefined {
  const extension = name.split('.').at(-1)?.toLowerCase() ?? '';

  switch (extension) {
    case 'csv':
    case 'tsv':
      return { kind: 'table' };
    case 'markdown':
    case 'md':
      return { kind: 'markdown' };
    case 'log':
    case 'txt':
      return { kind: 'plain' };
    default: {
      const language = Object.hasOwn(languages, extension)
        ? languages[extension]
        : undefined;

      return language ? { kind: 'code', language } : undefined;
    }
  }
}

function separator(text: string) {
  const [line = ''] = text.split('\n', 1);

  const count = (mark: string) => line.split(mark).length;

  return [',', ';', '\t'].toSorted((a, b) => count(b) - count(a))[0];
}

export function parseTable(text: string, limit: number) {
  const mark = separator(text);

  const rows: string[][] = [];

  let cell = '';
  let quoted = false;
  let row: string[] = [];

  const endRow = () => {
    row.push(cell);

    if (row.length > 1 || cell) {
      rows.push(row);
    }

    cell = '';
    row = [];
  };

  for (let index = 0; index < text.length && rows.length < limit; index += 1) {
    const character = text[index];

    if (quoted) {
      if (character !== '"') {
        cell += character;
      } else if (text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = false;
      }
    } else if (character === '"' && cell === '') {
      quoted = true;
    } else if (character === mark) {
      row.push(cell);
      cell = '';
    } else if (character === '\n') {
      endRow();
    } else if (character !== '\r') {
      cell += character;
    }
  }

  if (rows.length < limit) {
    endRow();
  }

  return rows;
}

export function uploadTextQueryOptions(id: string) {
  return queryOptions({
    queryFn: async ({ signal }) =>
      (await loadFile(uploadUrl(id), signal)).text(),
    queryKey: ['upload-text', id],
    retry: 3,
    staleTime: Infinity,
  });
}

const FORMATS = {
  document: {
    extension: 'md',
    path: '/export?format=md',
    type: 'text/markdown',
  },
  presentation: {
    extension: 'pdf',
    path: '/export/pdf',
    type: 'application/pdf',
  },
  spreadsheets: {
    extension: 'csv',
    path: '/export?format=csv',
    type: 'text/csv',
  },
};

const FILE =
  /^\/(document|presentation|spreadsheets)(?:\/u\/\d+)?\/d\/(?!e\/)[\w-]+/;

export function googleExport(source: string) {
  const { hash, hostname, origin, pathname, searchParams } = new URL(source);

  const [file, kind] = FILE.exec(pathname) ?? [];

  if (hostname !== 'docs.google.com' || !file) {
    return undefined;
  }

  const { extension, path, type } = FORMATS[kind as keyof typeof FORMATS];

  const url = new URL(`${origin}${file}${path}`);

  const sheet =
    new URLSearchParams(hash.slice(1)).get('gid') ?? searchParams.get('gid');

  if (kind === 'spreadsheets' && sheet !== null) {
    url.searchParams.set('gid', sheet);
  }

  return { extension, type, url: url.href };
}

export function withoutPictures(markdown: string) {
  return markdown
    .replaceAll(/^\[image\d+\]: <data:[^>]*>\s*$/gm, '')
    .replaceAll(/!\[[^\]]*\]\[image\d+\]/g, '')
    .trimEnd();
}

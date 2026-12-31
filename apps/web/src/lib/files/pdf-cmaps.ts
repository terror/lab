const urls = import.meta.glob<string>(
  '../../../node_modules/pdfjs-dist/cmaps/*.bcmap',
  { eager: true, import: 'default', query: '?url&no-inline' }
);

export const cmaps = Object.entries(urls).map(
  ([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url] as const
);

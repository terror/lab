import { plain } from './plain';

const leading = /^((?:>(?: .*)?(?:\n|$))+)\n*/;

export function withQuotes(quotes: readonly string[], text: string) {
  return [...quotes.map((quote) => quote.replace(/^/gm, '> ')), text]
    .filter(Boolean)
    .join('\n\n');
}

const partCode = /(?<=^Part of the app “.*)\n```html\n[^]*\n```$/;

export function partQuote(
  app: string,
  { html, label, path }: { html: string; label: string; path: string }
) {
  return [
    `Part of the app “${app}”: ${label}`,
    '```html',
    `<!-- ${path} -->`,
    html,
    '```',
  ].join('\n');
}

export function markQuote(picture: string) {
  return `The marked part of “${picture}”`;
}

export function quotePreview(quote: string) {
  return (
    plain(quote.replace(partCode, ''))
      .replace(/\n\s*\n/g, '\n')
      .trim() || quote
  );
}

export function splitQuotes(content: string): {
  quotes: string[];
  text: string;
} {
  const match = leading.exec(content);

  const quote = match?.[1]?.replace(/^> ?/gm, '').trim();

  if (!match || !quote) {
    return { quotes: [], text: content };
  }

  const { quotes, text } = splitQuotes(content.slice(match[0].length));

  return { quotes: [quote, ...quotes], text };
}

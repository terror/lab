export const CITED = 'cite:';

const site = /^[a-z\d-]+(\.[a-z\d-]+)+$/;

const fence = /^[ \t>]*(`{3,}|~{3,})/;

const links = /\\.|(`+).*?\1|!?\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))*)\)/g;

function cited(text: string, href: string) {
  const name = text.trim().toLowerCase();

  if (!site.test(name) || !URL.canParse(href)) {
    return false;
  }

  const { hostname, pathname, search } = new URL(href);

  return `.${hostname}`.endsWith(`.${name}`) && pathname + search !== '/';
}

export function markCitations(markdown: string) {
  let open: string | undefined;

  return markdown
    .split('\n')
    .map((line) => {
      const marker = fence.exec(line)?.[1];

      if (open !== undefined) {
        if (marker?.startsWith(open)) {
          open = undefined;
        }

        return line;
      }

      if (marker !== undefined) {
        open = marker;

        return line;
      }

      return line.replace(
        links,
        (link: string, _ticks: unknown, text?: string, href?: string) =>
          text !== undefined &&
          href !== undefined &&
          !link.startsWith('!') &&
          cited(text, href)
            ? `[${text}](${CITED}${href})`
            : link
      );
    })
    .join('\n');
}

export function withoutMark(href: string) {
  return href.startsWith(CITED) ? href.slice(CITED.length) : href;
}

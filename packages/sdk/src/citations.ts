export const CITED = 'cite:';

export const PENDING_LINK = 'streamdown:incomplete-link';

const site = /^[a-z\d-]+(\.[a-z\d-]+)+$/;

const fence = /^[ \t>]*(`{3,}|~{3,})/;

const links = /\\.|(`+).*?\1|!?\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))*)\)/g;

function address(href: string) {
  try {
    return new URL(href);
  } catch {
    return undefined;
  }
}

export function samePage(first: string, second: string) {
  return (address(first)?.href ?? first) === (address(second)?.href ?? second);
}

export function cited(text: string, href: string) {
  const name = text.trim().toLowerCase();

  if (!site.test(name)) {
    return false;
  }

  if (href === PENDING_LINK) {
    return true;
  }

  const url = address(href);

  return (
    url !== undefined &&
    ['http:', 'https:'].includes(url.protocol) &&
    `.${url.hostname}`.endsWith(`.${name}`) &&
    url.pathname + url.search !== '/'
  );
}

export function withoutCitations(markdown: string) {
  return markdown.replace(
    /\s*\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))*)\)/g,
    (link, text: string, href: string) => (cited(text, href) ? '' : link)
  );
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

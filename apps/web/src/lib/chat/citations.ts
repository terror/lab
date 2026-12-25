export const PENDING_LINK = 'streamdown:incomplete-link';

const site = /^[a-z\d-]+(\.[a-z\d-]+)+$/;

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

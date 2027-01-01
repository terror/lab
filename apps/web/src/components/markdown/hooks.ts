function tableButton(action: 'copy' | 'download', label: string) {
  return `<button aria-label="${label} table" data-table-action="${action}" type="button">${label}</button>`;
}

const tableHeader = `<div data-table-header>${tableButton('copy', 'Copy')}${tableButton('download', 'Download')}</div>`;

const styledTags = [
  'blockquote',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'li',
  'ol',
  'td',
  'th',
  'thead',
  'tr',
  'ul',
];

function marked(tag: string) {
  return (html: string) =>
    html.replace(new RegExp(`^<${tag}>`), `<${tag} data-markdown="${tag}">`);
}

const markedTable = marked('table');

export function scrollingTable(html: string) {
  return `<div data-table-rows>${markedTable(html)}</div>`;
}

export const hooks = {
  ...Object.fromEntries(styledTags.map((tag) => [tag, marked(tag)])),
  img: (html: string) => `<span data-picture>${html}</span>`,
  svg: (html: string) =>
    html.includes('data-markdown="math-display"')
      ? `<span data-formula>${html}</span>`
      : html,
  table: (html: string) =>
    `<div data-table>${tableHeader}${scrollingTable(html)}</div>`,
};

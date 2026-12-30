const CONTENTS = 'README.md';

const ROOT = '../../../../../docs/';

export type Page = {
  detail: string;
  path: string;
  source: string;
  title: string;
};

type Section = { name: string; pages: Page[] };

type Files = Readonly<Record<string, string>>;

function addressOf(file: string) {
  return file === CONTENTS ? '/docs' : `/docs/${file.replace(/\.md$/, '')}`;
}

function linked(files: Files, from: string) {
  const source = files[from];

  if (source === undefined) {
    throw new Error(`docs/${from} is missing`);
  }

  return source.replaceAll(
    /\]\((?![a-z]+:|#)([^)#]+)(#[^)]*)?\)/g,
    (_, link: string, hash = '') => {
      const file = new URL(link, `https://docs/${from}`).pathname.slice(1);

      if (!(file in files)) {
        throw new Error(`docs/${from} links to ${link}, which is missing`);
      }

      return `](${addressOf(file)}${hash})`;
    }
  );
}

export function parseDocs(files: Files) {
  const [intro = '', ...groups] = linked(files, CONTENTS).split(/^## /m);

  const sections = groups.map((group): Section => {
    const [name = ''] = group.split('\n', 1);

    const entries = group.matchAll(
      /^- \[(.+?)\]\(\/docs\/(.+?)\):\s+(.+(?:\n {2}.+)*)/gm
    );

    return {
      name,
      pages: Array.from(entries, ([, title = '', path = '', detail = '']) => ({
        detail: detail.replaceAll(/\s+/g, ' '),
        path,
        source: linked(files, `${path}.md`),
        title,
      })),
    };
  });

  const listed = new Set(
    sections.flatMap(({ pages }) => pages.map(({ path }) => `${path}.md`))
  );

  for (const file of Object.keys(files)) {
    if (file !== CONTENTS && !listed.has(file)) {
      throw new Error(`docs/${file} isn’t listed in docs/${CONTENTS}`);
    }
  }

  return { intro, sections };
}

const files = import.meta.glob<string>('../../../../../docs/**/*.md', {
  eager: true,
  import: 'default',
  query: '?raw',
});

export const docs = parseDocs(
  Object.fromEntries(
    Object.entries(files).map(([path, source]) => [
      path.slice(ROOT.length),
      source,
    ])
  )
);

const words = /"(?:\\.|[^"\\])*"|[\n\]]/g;

function word(literal: string) {
  try {
    return String(JSON.parse(literal)).trim();
  } catch {
    return '';
  }
}

export function cardText(code: string) {
  const lines = [...code.matchAll(words)].reduce<string[][]>(
    (rows, [token]) =>
      token.startsWith('"')
        ? [...rows.slice(0, -1), [...(rows.at(-1) ?? []), word(token)]]
        : [...rows, []],
    [[]]
  );

  return lines
    .map((line) => line.filter(Boolean).join(' · '))
    .filter(Boolean)
    .join('\n');
}

export function withoutCards(markdown: string) {
  return markdown.replace(
    /^```card\b[^\n]*\n([\s\S]*?)(?:^```[ \t]*$|(?![\s\S]))/gm,
    (_, code: string) => cardText(code)
  );
}

export const cardSignatures = [
  'Card(children: (Stats | Bars | Table | Steps | Choices)[]) — The root. Stacks its children.',
  'Stats(items: Stat[]) — Two to four key numbers side by side.',
  'Stat(label: string, value: string, note?: string) — One number, already formatted.',
  'Bars(title: string, items: Bar[]) — Compares amounts, largest first.',
  'Bar(label: string, amount: number, display: string) — One amount. display is the amount as people read it.',
  'Table(columns: string[], rows: string[][]) — Compares options. The first column names each row.',
  'Steps(items: Step[]) — Steps to follow, in order.',
  'Step(title: string, detail?: string) — One step.',
  'Choices(items: Choice[]) — Two to four things the user could ask next. Always last.',
  'Choice(label: string) — A button. Clicking it sends the label as the user’s next message.',
];

export const cardExample = `root = Card([totals, where, next])
totals = Stats([spent, daily])
spent = Stat("Spent", "$2,418", "$96 less than October")
daily = Stat("Per day", "$80.60")
where = Bars("Where it went", [home, food])
home = Bar("Home", 1120, "$1,120")
food = Bar("Groceries", 604, "$604")
next = Choices([compare])
compare = Choice("Compare with last year")`;

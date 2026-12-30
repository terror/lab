const money = new Intl.NumberFormat('en-US', {
  currency: 'USD',
  style: 'currency',
});

const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

export function dollars(value: number) {
  return money.format(value);
}

export function date(value: string) {
  return day.format(new Date(value));
}

export function time(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(value));
}

export function columns(rows: readonly (readonly string[])[]) {
  const widths = (rows[0] ?? []).map((_, index) =>
    Math.max(...rows.map((row) => Bun.stringWidth(row[index] ?? '')))
  );

  return rows
    .map((row) =>
      row
        .map((cell, index) => {
          const gap = (widths[index] ?? 0) - Bun.stringWidth(cell);

          return cell + ' '.repeat(gap);
        })
        .join('  ')
        .trimEnd()
    )
    .join('\n');
}

export function table(
  headings: readonly string[],
  rows: readonly (readonly string[])[],
  empty: string
) {
  return rows.length === 0 ? empty : columns([headings, ...rows]);
}

export function numbered(value: string) {
  const id = Number(value);

  if (!Number.isInteger(id) || id <= 0) {
    throw new Error(
      `${value} isn’t a number. Lists show the number of each one.`
    );
  }

  return id;
}

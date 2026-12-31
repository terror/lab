export function table(
  headings: readonly string[],
  rows: readonly (readonly string[])[],
  empty: string
) {
  if (rows.length === 0) {
    return empty;
  }

  const lines = [headings, ...rows].map((line) =>
    line.map((cell) => cell.replaceAll(/\s+/g, ' '))
  );

  const widths = headings.map((_, column) =>
    Math.max(...lines.map((line) => Bun.stringWidth(line[column] ?? '')))
  );

  return lines
    .map((line) =>
      line
        .map(
          (cell, column) =>
            cell + ' '.repeat((widths[column] ?? 0) - Bun.stringWidth(cell) + 2)
        )
        .join('')
        .trimEnd()
    )
    .join('\n');
}

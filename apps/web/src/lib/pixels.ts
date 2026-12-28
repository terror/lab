export function tracePixels(
  rows: readonly string[],
  ink: string,
  { cell = 1, x = 0, y = 0 } = {}
) {
  return rows
    .flatMap((row, line) =>
      [...row.matchAll(new RegExp(`${ink}+`, 'g'))].map(({ 0: run, index }) => {
        const width = run.length * cell;

        return `M${x + index * cell} ${y + line * cell}h${width}v${cell}h-${width}z`;
      })
    )
    .join('');
}

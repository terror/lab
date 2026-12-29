const CLOSE = 0.08;

export function pageZoom({
  devicePixelRatio,
  innerWidth,
  outerWidth,
}: Pick<Window, 'devicePixelRatio' | 'innerWidth' | 'outerWidth'>) {
  const rough = outerWidth / innerWidth;

  return (
    [1, 2, 3]
      .map((density) => devicePixelRatio / density)
      .find((zoom) => Math.abs(zoom - rough) < CLOSE * zoom) ?? 1
  );
}

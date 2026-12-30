import { expect, test } from 'vitest';

import { benchPictures } from './bench-pictures';

test('every row of every bench picture is as wide as the shelf expects', () => {
  expect(
    Object.entries(benchPictures).filter(([, rows]) =>
      rows.some((row) => !/^[.Pacgiklnoprswy]{16}$/.test(row))
    )
  ).toEqual([]);
});

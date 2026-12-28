import { expect, test } from 'vitest';

import { pictureFrames, pictureNames } from './sample-pictures';

test('both frames of every picture fill the grid', () => {
  expect(
    pictureNames.filter((name) => {
      const { lively, rest } = pictureFrames(name);

      return [lively, rest].some(
        (rows) =>
          rows.length !== 20 ||
          rows.some((row) => !/^[.ckmopswy]{28}$/.test(row))
      );
    })
  ).toEqual([]);
});

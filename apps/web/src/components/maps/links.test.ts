import { expect, test } from 'vitest';

import { mapLinks } from './links';

test('a place opens in each maps app', () => {
  expect(
    mapLinks({
      address: 'bar & baz',
      id: 'qux',
      latitude: 1.5,
      longitude: -2.5,
      name: 'foo',
    })
  ).toEqual([
    {
      href: 'https://maps.apple.com/place?coordinate=1.5%2C-2.5&name=foo',
      name: 'Apple Maps',
    },
    {
      href: 'https://www.google.com/maps/search/?api=1&query=foo%2C+bar+%26+baz',
      name: 'Google Maps',
    },
    {
      href: 'https://waze.com/ul?ll=1.5%2C-2.5&navigate=yes',
      name: 'Waze',
    },
  ]);
});

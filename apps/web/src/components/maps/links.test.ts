import { expect, test } from 'vitest';

import { mapLinks, routeLinks } from './links';

function at(latitude: number) {
  return {
    address: 'foo',
    id: String(latitude),
    latitude,
    longitude: 0,
    name: 'bar',
  };
}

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

test('a route opens in the maps apps that can follow it', () => {
  const [start, stop, end] = [at(1), at(2), at(3)];

  expect([
    routeLinks([start, end], 'drive').map(({ href }) => href),
    routeLinks([start, stop, end], 'drive').map(({ href }) => href),
    routeLinks([start, end], 'walk').map(({ name }) => name),
    routeLinks([{ ...start, here: true }, end], 'walk').map(({ href }) => href),
  ]).toEqual([
    [
      'https://maps.apple.com/directions?source=1%2C0&destination=3%2C0&mode=driving',
      'https://www.google.com/maps/dir/?api=1&destination=3%2C0&origin=1%2C0&travelmode=driving',
      'https://waze.com/ul?ll=3%2C0&navigate=yes',
    ],
    [
      'https://maps.apple.com/directions?source=1%2C0&waypoint=2%2C0&destination=3%2C0&mode=driving',
      'https://www.google.com/maps/dir/?api=1&destination=3%2C0&origin=1%2C0&travelmode=driving&waypoints=2%2C0',
    ],
    ['Apple Maps', 'Google Maps'],
    [
      'https://maps.apple.com/directions?destination=3%2C0&mode=walking',
      'https://www.google.com/maps/dir/?api=1&destination=3%2C0&travelmode=walking',
    ],
  ]);
});

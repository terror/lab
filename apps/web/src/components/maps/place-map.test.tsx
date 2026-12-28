import { renderWithQuery, stubFetch } from '@/test/helpers';
import '@/index.css';
import { expect, test } from 'vitest';

import { PlaceMap } from './place-map';

const places = ['foo', 'bar'].map((name, index) => ({
  address: 'baz',
  id: name,
  latitude: index,
  longitude: index,
  name,
}));

test('a route says how long it takes and opens in a maps app', async () => {
  stubFetch(() => Response.json({ layers: [], sources: {}, version: 8 }));

  const { screen } = await renderWithQuery(
    <PlaceMap
      places={places}
      route={{
        distance: 1_234,
        duration: 3_700,
        line: [
          [0, 0],
          [1, 1],
        ],
        mode: 'walk',
      }}
    />
  );

  await expect
    .element(screen.getByText('1 hr 2 min · 1.2 km · On foot'))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Open the route in maps' }).click();

  await expect
    .element(screen.getByRole('menuitem', { name: 'Apple Maps' }))
    .toHaveAttribute(
      'href',
      'https://maps.apple.com/directions?source=0%2C0&destination=1%2C1&mode=walking'
    );
});

test('places are pinned in order and open in a maps app', async () => {
  stubFetch(() => Response.json({ layers: [], sources: {}, version: 8 }));

  const { screen } = await renderWithQuery(<PlaceMap places={places} />);

  await expect
    .poll(() =>
      Array.from(
        screen.container.querySelectorAll('.maplibregl-marker'),
        ({ textContent }) => textContent
      )
    )
    .toEqual(['1', '2']);

  await screen.getByRole('button', { name: 'Open bar in maps' }).click();

  await expect
    .element(screen.getByRole('menuitem', { name: 'Waze' }))
    .toHaveAttribute('href', 'https://waze.com/ul?ll=1%2C1&navigate=yes');
});

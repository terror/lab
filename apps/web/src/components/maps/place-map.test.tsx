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

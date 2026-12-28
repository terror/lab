import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { call, raw, upload } from '../../test/client';
import app from '../app';
import { db } from '../core/db';

async function setPicture(headers: Headers, picture: File) {
  const form = new FormData();

  form.set('picture', picture);

  const response = await app.request('/api/profile/picture', {
    body: form,
    headers,
    method: 'PUT',
  });

  return {
    body: (await response.json()) as { error?: string; image?: string },
    status: response.status,
  };
}

async function image(headers: Headers) {
  const { body } = await call(headers, 'GET', '/auth/get-session');

  return body.user.image;
}

test('a name can be changed but not left blank', async () => {
  const headers = await signIn();

  const blank = await call(headers, 'PATCH', '/profile', { name: ' ' });

  const changed = await call(headers, 'PATCH', '/profile', {
    name: ' foo\n bar ',
  });

  const { body } = await call(headers, 'GET', '/auth/get-session');

  expect({ blank, changed, name: body.user.name }).toEqual({
    blank: {
      body: { error: 'Too small: expected string to have >=1 characters' },
      status: 400,
    },
    changed: { body: { name: 'foo bar' }, status: 200 },
    name: 'foo bar',
  });
});

test('a profile picture can be uploaded and removed', async () => {
  const headers = await signIn();

  const rejected = await setPicture(
    headers,
    new File(['foo'], 'foo.txt', { type: 'text/plain' })
  );

  const set = await setPicture(
    headers,
    new File(['bar'], 'bar.png', { type: 'image/png' })
  );

  const shown = await image(headers);

  await call(headers, 'DELETE', '/profile/picture');

  expect({ rejected, removed: await image(headers), set, shown }).toEqual({
    rejected: {
      body: {
        error: 'Choose a PNG, JPEG, GIF, or WebP image up to 5 MB',
      },
      status: 400,
    },
    removed: null,
    set: { body: { image: shown }, status: 200 },
    shown: set.body.image,
  });
});

test('deleting an account clears its files from the browser', async () => {
  const headers = await signIn();

  const response = await raw(headers, '/profile', 'DELETE');

  expect({
    body: await response.text(),
    clearSiteData: response.headers.get('clear-site-data'),
    status: response.status,
  }).toEqual({
    body: '',
    clearSiteData: '"cache"',
    status: 204,
  });
});

test('other people can load a profile picture but not other files', async () => {
  const [headers, other] = [await signIn(), await signIn()];

  const set = await setPicture(
    headers,
    new File(['foo'], 'foo.png', { type: 'image/png' })
  );

  const { body } = await upload(headers);

  const file = `/api/uploads/${body.id}`;

  const { user } = (await call(other, 'GET', '/auth/get-session')).body;

  await db
    .update(schema.user)
    .set({ image: file })
    .where(eq(schema.user.id, user.id));

  const picture = await app.request(set.body.image ?? '', { headers: other });

  const hidden = await app.request(file, { headers: other });

  expect({
    forged: await image(other),
    hidden: hidden.status,
    picture: [picture.status, await picture.text()],
  }).toEqual({ forged: file, hidden: 404, picture: [200, 'foo'] });
});

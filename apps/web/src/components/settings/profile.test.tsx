import { Toaster } from '@/components/ui/sonner';
import {
  renderWithQuery,
  renderWithRouter,
  sent,
  sentPaths,
  stubFetch,
} from '@/test/helpers';
import { assert, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Profile, YourData } from './profile';

const user = {
  createdAt: new Date(0).toISOString(),
  email: 'foo@bar.com',
  emailVerified: true,
  id: 'foo',
  name: 'foo',
  updatedAt: new Date(0).toISOString(),
};

vi.mock('@/lib/data/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/auth')>()),
  useUser: () => ({ ...user, image: '/foo.png' }),
}));

function respond(
  admin: boolean,
  {
    memory = Promise.resolve(),
    picture = Promise.resolve(Response.json({ image: '/bar.png' })),
  } = {}
) {
  return stubFetch(async ({ pathname }, init) => {
    if (pathname === '/api/auth/get-session') {
      return Response.json({ session: { id: 'bar', userId: 'foo' }, user });
    }

    if (init?.method === 'DELETE') {
      return new Response(null, { status: 204 });
    }

    if (pathname === '/api/profile/picture' && init?.method === 'PUT') {
      return picture;
    }

    if (pathname === '/api/mcp/agents') {
      return Response.json({ agents: [] });
    }

    if (pathname === '/api/profile') {
      return Response.json({ admin });
    }

    if (init?.method === 'PATCH' && typeof init.body === 'string') {
      await memory;

      return Response.json({
        instructions: JSON.parse(init.body).instructions,
        memories: [],
        referenceChats: false,
      });
    }

    return Response.json({
      instructions: '',
      memories: [],
      referenceChats: false,
    });
  });
}

test('people can export their data and delete their account', async () => {
  const fetch = respond(false);

  const { screen } = await renderWithQuery(<YourData />);

  await expect
    .element(screen.getByRole('link', { name: 'Export data' }))
    .toHaveAttribute('href', '/api/profile/export');

  await expect
    .element(screen.getByRole('link', { name: 'Export data' }))
    .toHaveAttribute('download', 'lab-export.json');

  await screen.getByRole('button', { name: 'Delete account' }).click();
  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete account' })
    .click();

  await expect.poll(() => sentPaths(fetch, 'DELETE')).toContain('/api/profile');
});

test('leaving Lab offers a copy of their data first', async () => {
  const fetch = respond(false);

  const { screen } = await renderWithQuery(<YourData />);

  await screen.getByRole('button', { name: 'Leave Lab' }).click();

  const dialog = screen.getByRole('alertdialog');

  await expect
    .element(dialog.getByRole('link', { name: 'Export data first' }))
    .toHaveAttribute('href', '/api/profile/export');

  await expect
    .element(dialog.getByRole('link', { name: 'Export data first' }))
    .toHaveAttribute('download', 'lab-export.json');

  await dialog.getByRole('button', { name: 'Leave Lab' }).click();

  await expect
    .poll(() => sentPaths(fetch, 'POST'))
    .toContain('/api/profile/leave');
});

test('the admin cannot leave or delete their account', async () => {
  respond(true);

  const { screen } = await renderWithQuery(<YourData />);

  await expect
    .element(screen.getByRole('link', { name: 'Export data' }))
    .toBeVisible();

  await expect.poll(() => screen.getByRole('button').query()).toBeNull();
});

test('advanced settings save to the account', async () => {
  const fetch = respond(false);

  const { screen } = await renderWithRouter(() => <Profile />);

  await screen.getByRole('button', { name: 'Queue' }).click();

  await screen
    .getByRole('switch', { exact: false, name: 'Developer mode' })
    .click();

  await expect
    .poll(() => sent(fetch, 'PATCH'))
    .toEqual([
      ['PATCH', '/api/preferences', JSON.stringify({ followUp: 'queue' })],
      ['PATCH', '/api/preferences', JSON.stringify({ developerMode: true })],
    ]);
});

test('changing your name saves it', async () => {
  const fetch = respond(false);

  const { screen } = await renderWithRouter(() => <Profile />);

  const field = screen.getByRole('textbox', { name: 'Name' });
  const save = screen.getByRole('button', { name: 'Save' });

  await field.fill(' ');
  await expect.element(save).toBeDisabled();

  await field.fill('bar');
  await save.click();

  await expect.element(screen.getByText('Saved')).toBeVisible();

  expect(sent(fetch, 'PATCH')).toEqual([
    ['PATCH', '/api/profile', JSON.stringify({ name: 'bar' })],
  ]);
  expect(save.query()).toBeNull();
});

test('removing the profile picture asks first', async () => {
  const fetch = respond(false);

  const { screen } = await renderWithRouter(() => <Profile />);

  await screen.getByRole('button', { name: 'Edit profile picture' }).click();
  await screen.getByRole('menuitem', { name: 'Remove picture' }).click();
  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Remove' })
    .click();

  await expect
    .poll(() => sentPaths(fetch, 'DELETE'))
    .toEqual(['/api/profile/picture']);
});

test('the picture menu opens by keyboard and shows an upload in progress', async () => {
  const picture = Promise.withResolvers<Response>();
  const fetch = respond(false, { picture: picture.promise });
  const choose = vi.spyOn(HTMLInputElement.prototype, 'click');

  const { screen } = await renderWithRouter(() => <Profile />);

  const edit = screen.getByRole('button', { name: 'Edit profile picture' });

  edit.element().focus();

  await userEvent.keyboard('{Enter}');

  await expect
    .element(screen.getByRole('menuitem', { name: 'Change picture' }))
    .toHaveFocus();

  await userEvent.keyboard('{Enter}');

  expect(choose).toHaveBeenCalledOnce();

  const input = screen.getByLabelText('Upload picture');

  await input.upload(new File(['bar'], 'foo.png', { type: 'image/png' }));

  await expect.element(edit).toBeDisabled();
  await expect.element(edit).toHaveAttribute('aria-busy', 'true');
  await expect.element(input).toHaveValue('');

  const [, path, body] = sent(fetch, 'PUT')[0] ?? [];

  assert(body instanceof FormData);

  const file = body.get('picture');

  assert(file instanceof File);

  expect([path, file.name, file.type, await file.text()]).toEqual([
    '/api/profile/picture',
    'foo.png',
    'image/png',
    'bar',
  ]);

  picture.resolve(Response.json({ image: '/bar.png' }));

  await expect.element(edit).toBeEnabled();
  await expect.element(edit).toHaveAttribute('aria-busy', 'false');
});

test('instructions offer Save once edited and say when they are saved', async () => {
  respond(false);

  const { screen } = await renderWithRouter(() => <Profile />);

  const field = screen.getByRole('textbox', { name: 'Instructions' });
  const save = screen.getByRole('button', { name: 'Save' });

  await expect.element(field).toBeVisible();
  expect(save.query()).toBeNull();

  await field.fill('foo');
  await save.click();

  await expect
    .poll(() => screen.getByRole('status').last().element().textContent)
    .toBe('Saved');
  await expect.element(field).toHaveValue('foo');
  expect(save.query()).toBeNull();

  await field.fill('bar');

  await expect
    .poll(() => screen.getByRole('status').last().element().textContent)
    .toBe('');
  await expect.element(save).toBeEnabled();
});

test('instructions typed during a save stay unsaved', async () => {
  const memory = Promise.withResolvers<void>();

  respond(false, { memory: memory.promise });

  const { client, screen } = await renderWithRouter(() => <Profile />);

  const field = screen.getByRole('textbox', { name: 'Instructions' });
  const save = screen.getByRole('button', { name: 'Save' });

  await field.fill('foo');
  await save.click();
  await field.fill('bar');

  memory.resolve();

  await expect.poll(() => client.isMutating()).toBe(0);
  await expect.element(save).toBeEnabled();
  await expect.element(field).toHaveValue('bar');
});

test('a half-finished instruction draft gives way to a newer saved version', async () => {
  let instructions = 'foo';

  stubFetch(({ pathname }) => {
    if (pathname === '/api/auth/get-session') {
      return Response.json({ session: { id: 'bar', userId: 'foo' }, user });
    }

    if (pathname === '/api/profile') {
      return Response.json({ admin: false });
    }

    return Response.json({
      instructions,
      memories: [],
      referenceChats: false,
    });
  });

  const first = await renderWithRouter(() => <Profile />);
  const field = first.screen.getByRole('textbox', { name: 'Instructions' });

  await field.fill('bar');
  await first.screen.unmount();

  instructions = 'baz';

  const second = await renderWithRouter(() => <Profile />);

  await expect
    .element(second.screen.getByRole('textbox', { name: 'Instructions' }))
    .toHaveValue('baz');
});

test('a picture that fails to upload says so', async () => {
  respond(false, {
    picture: Promise.resolve(Response.json({ error: 'baz' }, { status: 400 })),
  });

  const { screen } = await renderWithRouter(() => (
    <>
      <Profile />
      <Toaster />
    </>
  ));

  await screen
    .getByLabelText('Upload picture')
    .upload(new File(['bar'], 'foo.png', { type: 'image/png' }));

  await expect.element(screen.getByText('baz')).toBeVisible();
});

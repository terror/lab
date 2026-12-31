import '@/index.css';
import type { Attachment } from '@/lib/data/attachments';
import { composer, files } from '@/test/composer';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

const matchMedia = window.matchMedia.bind(window);

const item = {
  conversation: { id: 1, title: 'bar' },
  createdAt: new Date(0).toISOString(),
  id: 1,
  kind: 'file',
  name: 'foo',
  size: 1,
  upload: null,
};

const replies: Record<string, unknown> = {
  '/api/capabilities': { ready: { images: false, web: false } },
  '/api/library': { items: [item], next: null },
  '/api/models': { default: null, models: [] },
  '/api/skills': { skills: [{ id: 'baz', name: 'baz' }] },
};

function stubMenu() {
  stubFetch(({ pathname }) =>
    pathname === '/api/library/1'
      ? new Response('baz')
      : Response.json(replies[pathname] ?? {})
  );
}

function Drafting({ attached }: { attached?: Attachment[] }) {
  const [attachments, setAttachments] = useState(attached ?? []);
  const [draft, setDraft] = useState('');
  const [skill, setSkill] = useState<string>();

  return composer({
    attachments,
    draft,
    onAttachmentsChange: setAttachments,
    onDraftChange: setDraft,
    onSkillChange: setSkill,
    skill,
    starters: true,
  });
}

function onPhone() {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    matchMedia(
      query === '(pointer: coarse) and (max-width: 767px)' ? 'all' : query
    )
  );
}

test('on a phone the attach menu opens as a sheet', async () => {
  stubMenu();
  onPhone();

  const { screen } = await renderWithQuery(<Drafting />);

  await screen.getByRole('button', { name: 'Add to your message' }).click();

  const sheet = screen.getByRole('dialog', { name: 'Add to your message' });

  await expect
    .poll(() =>
      [...sheet.element().querySelectorAll('button')].map(
        (button) => button.ariaLabel ?? button.textContent
      )
    )
    .toEqual([
      'Done',
      'Camera',
      'Photos',
      'Files',
      'foo',
      'Add from library',
      'Point at something',
      'Use a skill or action',
      'Make an app that remembers',
      'Run something every morning',
      'Compare options side by side',
      'Plan something with a checklist',
    ]);

  await sheet.getByRole('button', { name: 'foo' }).click();

  await expect
    .element(sheet.getByRole('button', { name: 'foo' }))
    .toHaveAttribute('aria-pressed', 'true');

  const input = document.querySelector('input[type=file]');

  const picked: unknown[] = [];

  input?.addEventListener('click', (event) => {
    event.preventDefault();
    picked.push([input.getAttribute('accept'), input.getAttribute('capture')]);
  });

  for (const name of ['Camera', 'Photos', 'Files']) {
    await sheet.getByRole('button', { name }).click();
    await expect.element(sheet).not.toBeInTheDocument();
    await screen.getByRole('button', { name: 'Add to your message' }).click();
  }

  expect(picked).toEqual([
    ['image/*', 'environment'],
    ['image/*', null],
    ['', null],
  ]);
});

test('recent files you tick attach and detach once the menu closes', async () => {
  stubMenu();

  const { screen } = await renderWithQuery(<Drafting />);

  const menu = screen.getByRole('button', { name: 'Add to your message' });
  const recent = screen.getByRole('menuitemcheckbox', { name: 'foo' });
  const attached = screen.getByRole('button', { name: 'Remove foo' });

  await menu.click();
  await recent.click();
  await expect.element(recent).toBeChecked();
  await userEvent.keyboard('{Escape}');
  await expect.element(attached).toBeVisible();

  await menu.click();
  await expect.element(recent).toBeChecked();
  await recent.click();
  await expect.element(recent).not.toBeChecked();
  await userEvent.keyboard('{Escape}');
  await expect.element(attached).not.toBeInTheDocument();
});

test('a recent file can be swapped for another when there is no room for more', async () => {
  stubFetch(({ pathname }) => {
    if (pathname === '/api/library/2') {
      return new Response('baz');
    }

    return Response.json(
      pathname === '/api/library'
        ? { items: [item, { ...item, id: 2, name: 'qux' }], next: null }
        : (replies[pathname] ?? {})
    );
  });

  const { screen } = await renderWithQuery(
    <Drafting
      attached={[
        ...files,
        { libraryId: 1, name: 'bar', text: 'bar', type: 'file' },
      ]}
    />
  );

  const other = screen.getByRole('menuitemcheckbox', { name: 'qux' });

  await screen.getByRole('button', { name: 'Add to your message' }).click();
  await expect.element(other).toBeDisabled();

  await screen.getByRole('menuitemcheckbox', { name: 'foo' }).click();
  await expect.element(other).toBeEnabled();

  await other.click();
  await userEvent.keyboard('{Escape}');

  await expect
    .element(screen.getByRole('button', { name: 'Remove qux' }))
    .toBeVisible();
  await expect
    .element(screen.getByRole('button', { name: 'Remove bar' }))
    .not.toBeInTheDocument();
});

test('the arrow keys step over the recent files', async () => {
  stubMenu();

  const { screen } = await renderWithQuery(<Drafting />);

  await screen.getByRole('button', { name: 'Add to your message' }).click();

  const recent = screen.getByRole('menuitemcheckbox', { name: 'foo' });

  await recent.hover();
  await userEvent.keyboard('{ArrowUp}');

  await expect
    .element(
      screen.getByRole('menuitem', { name: 'Plan something with a checklist' })
    )
    .toHaveFocus();

  await recent.hover();
  await userEvent.keyboard('{ArrowDown}');

  await expect
    .element(screen.getByRole('menuitem', { name: 'Add photos and files' }))
    .toHaveFocus();
});

test('a starter fills the message and selects its blank', async () => {
  stubMenu();

  const { screen } = await renderWithQuery(<Drafting />);

  await screen.getByRole('button', { name: 'Add to your message' }).click();
  await screen
    .getByRole('menuitem', { name: 'Run something every morning' })
    .click();

  const message = screen.getByLabelText('Message');

  await expect.element(message).toHaveFocus();
  await expect.element(message).toHaveValue('Every weekday at 8am, …');

  expect(window.getSelection()?.toString()).toBe('…');
});

test('a skill picked from the menu shows in the message until it is removed', async () => {
  stubMenu();

  const { screen } = await renderWithQuery(<Drafting />);

  await screen.getByRole('button', { name: 'Add to your message' }).click();
  await screen
    .getByRole('menuitem', { name: /^Use a skill or action/ })
    .click();
  await screen.getByRole('option', { name: 'baz' }).click();

  const chosen = screen.getByRole('button', { name: 'Remove baz' });

  await expect.element(chosen).toBeVisible();
  await expect.element(screen.getByLabelText('Message')).toHaveFocus();
  await expect.element(screen.getByLabelText('Message')).toHaveValue('');

  await chosen.click();

  await expect.element(chosen).not.toBeInTheDocument();
  await expect.element(screen.getByLabelText('Message')).toHaveFocus();
});

test('on a phone skills and actions open from the sheet', async () => {
  stubMenu();
  onPhone();

  const { screen } = await renderWithQuery(<Drafting />);

  const option = screen.getByRole('option', { name: 'baz' });

  await screen.getByRole('button', { name: 'Add to your message' }).click();
  await screen
    .getByRole('dialog')
    .getByRole('button', { name: 'Use a skill or action' })
    .click();
  await expect.element(option).toBeVisible();
});

test('adding from the library closes it while the file is still being read', async () => {
  stubFetch(({ pathname }) =>
    pathname === '/api/library/1'
      ? new Promise<Response>(() => undefined)
      : Response.json({ default: null, items: [item], models: [], next: null })
  );

  const { screen } = await renderWithQuery(composer());

  await screen.getByRole('button', { name: 'Add to your message' }).click();
  await screen.getByRole('menuitem', { name: 'Add from library' }).click();
  await screen.getByRole('button', { name: 'foo' }).click();
  await screen.getByRole('button', { name: 'Add 1' }).click();

  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  await expect.element(screen.getByLabelText('Reading foo')).toBeVisible();
});

test('closing the library gives focus back to the button that opened it', async () => {
  stubMenu();

  const { screen } = await renderWithQuery(<Drafting />);

  const opener = screen.getByRole('button', { name: 'Add to your message' });

  await opener.click();
  await screen.getByRole('menuitem', { name: 'Add from library' }).click();

  await expect
    .element(screen.getByRole('dialog', { name: 'Add from library' }))
    .toBeVisible();
  await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();

  await userEvent.keyboard('{Escape}');

  await expect.element(opener).toHaveFocus();
});

test('a message with no room for more files can still start in the background', async () => {
  stubMenu();

  const onBackground = vi.fn();

  const { screen } = await renderWithQuery(
    composer({ attachments: [...files, ...files.slice(0, 1)], onBackground })
  );

  await screen.getByRole('button', { name: 'Add to your message' }).click();
  await screen.getByRole('menuitem', { name: /^Start in background/ }).click();

  expect(onBackground.mock.calls).toEqual([['']]);
});

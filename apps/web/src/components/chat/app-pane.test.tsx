import { called, emitChat, openChat, replied, returned } from '@/test/chat';
import { drag, stubFetch } from '@/test/helpers';
import { useState } from 'react';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import '@/index.css';

import { Conversation } from './conversation';

function wrote(id: number, name: string, version: number) {
  const call = called(name, name, { content: 'foo', id: 'bar', title: 'baz' });

  return [
    replied(id, [call]),
    returned(id + 1, call, 'qux', {
      details: { id: 'bar', title: 'baz', version },
    }),
  ];
}

const created = wrote(1, 'artifact_create', 1);

const changed = [...created, ...wrote(3, 'artifact_update', 2)];

function moves() {
  return document.getAnimations().flatMap((animation) => {
    const name =
      animation instanceof CSSAnimation ? animation.animationName : '';

    return name.startsWith('beside') ? [name] : [];
  });
}

function Beside() {
  const [app, setApp] = useState<string>();

  return <Conversation app={app} id={1} onApp={setApp} />;
}

function Covered() {
  const [agent, setAgent] = useState<number | undefined>(2);

  return (
    <Conversation
      agent={agent}
      app='bar'
      id={1}
      onAgent={setAgent}
      onApp={() => undefined}
    />
  );
}

function SideChat() {
  const [app, setApp] = useState<string>();

  return (
    <Conversation app={app} id={1} onApp={setApp} onSide={() => undefined} />
  );
}

async function open(width: number, Chat = Beside) {
  await page.viewport(width, 800);

  stubFetch(({ pathname }) => {
    if (pathname === '/api/conversations/pins') {
      return Response.json({ pins: [] });
    }

    return Response.json(
      pathname === '/api/conversations/1/artifacts/bar'
        ? { content: 'foo', title: 'baz', version: 1 }
        : {}
    );
  });

  const { screen } = await openChat(<Chat />);

  emitChat(created);

  return screen;
}

test('an app opens beside its chat, follows its changes and closes back into its card', async () => {
  const screen = await open(1280);

  const pane = screen.getByRole('region', { name: 'App' });

  const frames = () =>
    [...screen.container.querySelectorAll('iframe')].map((frame) =>
      pane.query()?.contains(frame)
    );

  await screen.getByRole('button', { name: 'Open beside' }).click();

  await expect.element(screen.getByText('Open beside this chat')).toBeVisible();

  await expect
    .element(screen.getByRole('textbox', { name: 'Message' }))
    .toHaveFocus();

  await expect.poll(frames).toEqual([true]);

  emitChat(changed);

  await expect
    .poll(() => pane.element().querySelector('header')?.textContent)
    .toBe('bazv2');

  expect(frames()).toEqual([true]);

  await pane.getByRole('button', { name: 'Close' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Open beside' }))
    .toBeVisible();

  await expect.poll(frames).toEqual([undefined]);
});

test('the space beside a chat opens and closes gradually', async () => {
  const screen = await open(1280);

  await screen.getByRole('button', { name: 'Open beside' }).click();

  await expect.poll(moves).toEqual(['beside-open']);
  await expect.poll(moves).toEqual([]);

  await screen
    .getByRole('region', { name: 'App' })
    .getByRole('button', { name: 'Close' })
    .click();

  await expect.poll(moves).toEqual(['beside-close']);

  await expect
    .poll(() => screen.container.querySelector('[data-beside]'))
    .toBeNull();
});

test('files dropped on an open app are attached to its chat', async () => {
  const screen = await open(1280);

  await screen.getByRole('button', { name: 'Open beside' }).click();

  drag(
    'drop',
    screen.getByRole('region', { name: 'App' }).element(),
    'foo.txt'
  );

  await expect
    .element(screen.getByRole('button', { name: 'Remove foo.txt' }))
    .toBeVisible();
});

test('an app opens as a page when there is no room beside the chat', async () => {
  const screen = await open(900);

  await expect
    .element(screen.getByRole('link', { name: 'Open' }))
    .toHaveAttribute('href', '/apps/1/bar');
});

test('a subagent covers the open app, which is still there when it closes', async () => {
  const screen = await open(1280, Covered);

  const app = screen.getByRole('region', { name: 'App' });

  const subagent = screen.getByRole('region', { name: 'Subagent' });

  const frame = () => screen.container.querySelector('iframe');

  await expect.poll(frame).not.toBeNull();

  const before = frame();

  await expect.element(app).not.toBeInTheDocument();

  await subagent.getByRole('button', { name: 'Close' }).click();

  await expect.element(app).toBeVisible();

  expect(frame()).toBe(before);
});

test('an app opens over a side chat that hasn’t started', async () => {
  const screen = await open(1500, SideChat);

  emitChat([...created, replied(3, 'quux')]);

  await screen.getByRole('button', { name: 'More' }).last().click();
  await screen.getByRole('menuitem', { name: 'Side chat' }).click();

  const side = screen.getByRole('region', { name: 'Side chat' });

  await expect.element(side).toBeVisible();

  await screen.getByRole('button', { name: 'Open beside' }).click();

  await expect
    .element(screen.getByRole('region', { name: 'App' }))
    .toBeVisible();

  await expect.element(side).not.toBeInTheDocument();
});

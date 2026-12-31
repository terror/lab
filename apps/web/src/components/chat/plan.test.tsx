import { ToolConversation } from '@/lib/chat/tool-history';
import '@/index.css';
import { confetti } from '@/lib/feel/confetti';
import {
  emulateTouch,
  FakeEventSource,
  renderWithQuery,
  renderWithRouter,
  sent,
  stubFetch,
} from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Conversation } from './conversation';
import { Plan } from './plan';

vi.mock('@/lib/feel/confetti', () => ({ confetti: vi.fn() }));

test('each edit sends the whole plan', async () => {
  const fetch = stubFetch(() => new Response(null, { status: 204 }));

  const { screen } = await renderWithQuery(
    <ToolConversation value={7}>
      <Plan
        editable
        steps={[
          { status: 'done', text: 'foo' },
          { status: 'active', text: 'bar' },
          { status: 'pending', text: 'baz' },
        ]}
      />
    </ToolConversation>
  );

  await screen.getByRole('checkbox', { name: 'baz' }).click();
  await screen.getByRole('button', { name: 'Move “baz” up' }).click();
  await screen.getByRole('button', { name: 'Remove “foo”' }).click();
  await screen.getByRole('button', { name: 'Edit “bar”' }).click();
  await screen.getByRole('textbox', { name: 'Edit “bar”' }).fill('qux');
  await userEvent.keyboard('{Enter}');
  await screen.getByRole('textbox', { name: 'Add a step' }).fill('quux');
  await userEvent.keyboard('{Enter}');

  const plans = [
    [
      { status: 'done', text: 'foo' },
      { status: 'active', text: 'bar' },
      { status: 'pending', text: 'baz' },
    ],
    [
      { status: 'done', text: 'foo' },
      { status: 'active', text: 'bar' },
      { status: 'done', text: 'baz' },
    ],
    [
      { status: 'done', text: 'foo' },
      { status: 'done', text: 'baz' },
      { status: 'active', text: 'bar' },
    ],
    [
      { status: 'done', text: 'baz' },
      { status: 'active', text: 'bar' },
    ],
    [
      { status: 'done', text: 'baz' },
      { status: 'active', text: 'qux' },
    ],
    [
      { status: 'done', text: 'baz' },
      { status: 'active', text: 'qux' },
      { status: 'pending', text: 'quux' },
    ],
  ];

  await expect
    .poll(() => sent(fetch, 'PUT'))
    .toEqual(
      plans
        .slice(1)
        .map((steps, index) => [
          'PUT',
          '/api/conversations/7/plan',
          JSON.stringify({ base: plans[index], steps }),
        ])
    );
});

test('an edit stays while the one before it is still saving', async () => {
  const held = Promise.withResolvers<Response>();

  const fetch = stubFetch(() => held.promise);

  const { screen } = await renderWithQuery(
    <ToolConversation value={7}>
      <Plan
        editable
        steps={[
          { status: 'pending', text: 'foo' },
          { status: 'pending', text: 'bar' },
        ]}
      />
    </ToolConversation>
  );

  await screen.getByRole('button', { name: 'Remove “foo”' }).click();
  await screen.getByRole('button', { name: 'Remove “bar”' }).click();

  await screen.rerender(
    <ToolConversation value={7}>
      <Plan editable steps={[{ status: 'pending', text: 'bar' }]} />
    </ToolConversation>
  );

  expect({
    saves: sent(fetch, 'PUT').length,
    steps: screen.getByRole('checkbox').elements().length,
  }).toEqual({ saves: 1, steps: 0 });

  held.resolve(new Response(null, { status: 204 }));
});

test('a step that can’t be added goes back to where you typed it', async () => {
  stubFetch(() => Response.json({ error: 'foo' }, { status: 500 }));

  const { screen } = await renderWithQuery(
    <ToolConversation value={7}>
      <Plan editable steps={[]} />
    </ToolConversation>
  );

  const field = screen.getByRole('textbox', { name: 'Add a step' });

  await field.fill('bar');
  await userEvent.keyboard('{Enter}');

  await expect.element(field).toHaveValue('bar');
  await expect.element(screen.getByRole('listitem')).not.toBeInTheDocument();
});

test('steps that can’t be added go back one at a time', async () => {
  const held = Promise.withResolvers<undefined>();

  stubFetch(async () => {
    await held.promise;

    return Response.json({ error: 'foo' }, { status: 500 });
  });

  const { screen } = await renderWithQuery(
    <ToolConversation value={7}>
      <Plan editable steps={[]} />
    </ToolConversation>
  );

  const field = screen.getByRole('textbox', { name: 'Add a step' });

  await field.fill('bar');
  await userEvent.keyboard('{Enter}');
  await field.fill('baz');
  await userEvent.keyboard('{Enter}');

  held.resolve(undefined);

  await expect.element(field).toHaveValue('bar');

  await field.fill('');

  await expect.element(field).toHaveValue('baz');
});

test('edits that can’t be saved open again one at a time', async () => {
  const held = Promise.withResolvers<undefined>();

  stubFetch(async () => {
    await held.promise;

    return Response.json({ error: 'foo' }, { status: 500 });
  });

  const { screen } = await renderWithQuery(activePlan('bar'));

  for (const [text, next] of [
    ['foo', 'baz'],
    ['bar', 'qux'],
  ]) {
    await screen.getByRole('button', { name: `Edit “${text}”` }).click();
    await screen
      .getByRole('textbox', { name: `Edit “${text}”` })
      .fill(next ?? '');
    await userEvent.keyboard('{Enter}');
  }

  held.resolve(undefined);

  await expect
    .element(screen.getByRole('textbox', { name: 'Edit “foo”' }))
    .toHaveValue('baz');

  await screen.getByRole('button', { name: 'Edit “bar”' }).click();

  const input = screen.getByRole('textbox', { name: 'Edit “bar”' });

  await expect.element(input).toHaveValue('qux');

  await input.click();
  await userEvent.keyboard('{Escape}');

  await expect
    .element(screen.getByRole('textbox', { name: 'Edit “foo”' }))
    .toHaveValue('baz');
});

test('the enter that ends a composition keeps editing the step', async () => {
  const fetch = stubFetch(() => new Response(null, { status: 204 }));

  const { screen } = await renderWithQuery(
    <ToolConversation value={7}>
      <Plan editable steps={[{ status: 'active', text: 'foo' }]} />
    </ToolConversation>
  );

  await screen.getByRole('button', { name: 'Edit “foo”' }).click();

  const input = screen.getByRole('textbox', { name: 'Edit “foo”' });

  await input.fill('bar');

  input.element().dispatchEvent(
    new KeyboardEvent('keydown', {
      bubbles: true,
      isComposing: true,
      key: 'Enter',
    })
  );

  expect({
    editing: document.activeElement === input.element(),
    sent: sent(fetch, 'PUT'),
  }).toEqual({ editing: true, sent: [] });
});

function activePlan(text: string, editable = true) {
  return (
    <ToolConversation value={7}>
      <Plan
        editable={editable}
        steps={[
          { status: 'done', text: 'foo' },
          { status: 'active', text },
        ]}
      />
    </ToolConversation>
  );
}

test('a step you are editing keeps what you typed when Lab changes it', async () => {
  const fetch = stubFetch(() =>
    Response.json({ error: 'foo' }, { status: 409 })
  );

  const { screen } = await renderWithQuery(activePlan('bar'));

  await screen.getByRole('button', { name: 'Edit “bar”' }).click();

  const input = screen.getByRole('textbox', { name: 'Edit “bar”' });

  await input.fill('baz');
  await screen.rerender(activePlan('qux'));

  await expect.element(input).toHaveFocus();

  await userEvent.keyboard('{Enter}');

  await expect.poll(() => sent(fetch, 'PUT').length).toBe(1);
  await expect.element(input).toHaveValue('baz');

  expect(sent(fetch, 'PUT')).toEqual([
    [
      'PUT',
      '/api/conversations/7/plan',
      JSON.stringify({
        base: [
          { status: 'done', text: 'foo' },
          { status: 'active', text: 'qux' },
        ],
        steps: [
          { status: 'done', text: 'foo' },
          { status: 'active', text: 'baz' },
          { status: 'active', text: 'qux' },
        ],
      }),
    ],
  ]);

  await screen.rerender(activePlan('qux', false));

  await expect.element(input).not.toBeInTheDocument();

  expect(sent(fetch, 'PUT').length).toBe(1);
});

test('on a touch screen each step has one menu', async () => {
  await emulateTouch();

  const fetch = stubFetch(() => new Response(null, { status: 204 }));

  const { screen } = await renderWithQuery(activePlan('bar'));

  const choose = async (name: string) => {
    await screen.getByRole('button', { name: 'Options for “bar”' }).click();
    await screen.getByRole('menuitem', { name }).click();
  };

  await choose('Edit');

  await expect
    .element(screen.getByRole('textbox', { name: 'Edit “bar”' }))
    .toHaveFocus();

  await userEvent.keyboard('{Escape}');

  await choose('Move up');
  await choose('Move down');
  await choose('Remove');

  const foo = { status: 'done', text: 'foo' };
  const bar = { status: 'active', text: 'bar' };

  await expect
    .poll(() => sent(fetch, 'PUT').map(([, , body]) => body))
    .toEqual([
      JSON.stringify({ base: [foo, bar], steps: [bar, foo] }),
      JSON.stringify({ base: [bar, foo], steps: [foo, bar] }),
      JSON.stringify({ base: [foo, bar], steps: [foo] }),
    ]);
});

function plan(status: 'active' | 'done') {
  return (
    <ToolConversation value={7}>
      <Plan
        editable
        steps={[
          { status: 'done', text: 'foo' },
          { status, text: 'bar' },
        ]}
      />
    </ToolConversation>
  );
}

test('a plan celebrates once when its last step is done', async () => {
  const { screen } = await renderWithQuery(plan('active'));

  await screen.rerender(plan('done'));
  await screen.rerender(plan('active'));
  await screen.rerender(plan('done'));

  expect(
    vi
      .mocked(confetti)
      .mock.calls.map(([element]) => element.getAttribute('data-slot'))
  ).toEqual(['progress-count']);
});

test('the plan shows under the turn that wrote it and locks when the run ends', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch(({ pathname }) => {
    if (pathname.endsWith('/plan')) {
      return new Response(null, { status: 204 });
    }

    return Response.json(
      pathname.endsWith('/entries') ? { items: [] } : { models: [] }
    );
  });

  const { screen } = await renderWithRouter(() => <Conversation id={1} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': { run: {} } },
    entries: [
      {
        conversationId: 1,
        id: 2,
        kind: 'pi.assistant',
        model: [
          {
            content: [
              {
                arguments: {},
                id: 'bar',
                name: 'plan_update',
                type: 'toolCall',
              },
            ],
            role: 'assistant',
            timestamp: 0,
          },
        ],
      },
    ],
  });

  FakeEventSource.current?.emit('plan', {
    author: 'agent',
    callId: 'bar',
    steps: [{ status: 'pending', text: 'foo' }],
  });

  await screen.getByRole('checkbox', { name: 'foo' }).click();

  FakeEventSource.current?.emit('ops', [['s', ['docs', 'pi.live'], {}]]);

  await expect
    .element(screen.getByRole('checkbox', { name: 'foo' }))
    .toBeDisabled();

  expect(sent(fetch, 'PUT')).toEqual([
    [
      'PUT',
      '/api/conversations/1/plan',
      JSON.stringify({
        base: [{ status: 'pending', text: 'foo' }],
        steps: [{ status: 'done', text: 'foo' }],
      }),
    ],
  ]);
});

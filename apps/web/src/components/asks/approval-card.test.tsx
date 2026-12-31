import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { ApprovalCard } from './approval-card';

test('approving sends the decision and shows it', async () => {
  const fetch = stubFetch(() => new Response(null, { status: 204 }));

  const { screen } = await renderWithQuery(
    <ApprovalCard
      active
      approvals={[{ action: 'foo', callId: 'baz', summary: ['bar'] }]}
      conversationId={7}
    />
  );

  await screen.getByRole('button', { name: 'Approve' }).click();

  await expect.element(screen.getByText('Approved')).toBeVisible();

  expect(sent(fetch, 'POST')).toEqual([
    [
      'POST',
      '/api/conversations/7/answers',
      JSON.stringify({ answers: [{ answer: 'approved', callId: 'baz' }] }),
    ],
  ]);
});

test('always approving a connector tool answers this time too, and can be undone', async () => {
  const fetch = stubFetch(() => Response.json({ connectors: [] }));

  const { screen } = await renderWithQuery(
    <>
      <ApprovalCard
        active
        approvals={[
          {
            action: 'foo',
            callId: 'baz',
            summary: [],
            tool: { connector: 1, name: 'bar' },
          },
        ]}
        conversationId={7}
      />
      <Toaster />
    </>
  );

  await screen.getByRole('button', { name: 'Always approve' }).click();
  await screen.getByRole('button', { name: 'Undo' }).click();

  await expect
    .poll(() => sent(fetch, 'POST', 'PUT'))
    .toEqual([
      ['PUT', '/api/connectors/1/tools', '{"choices":{"bar":"allow"}}'],
      [
        'POST',
        '/api/conversations/7/answers',
        '{"answers":[{"answer":"approved","callId":"baz"}]}',
      ],
      ['PUT', '/api/connectors/1/tools', '{"choices":{"bar":"ask"}}'],
    ]);
});

test('a request can’t be answered twice while always approving saves', async () => {
  stubFetch(() => new Promise<Response>(() => undefined));

  const { screen } = await renderWithQuery(
    <ApprovalCard
      active
      approvals={[
        {
          action: 'foo',
          callId: 'baz',
          summary: [],
          tool: { connector: 1, name: 'bar' },
        },
      ]}
      conversationId={7}
    />
  );

  await screen.getByRole('button', { name: 'Always approve' }).click();

  await expect
    .poll(() =>
      [...screen.container.querySelectorAll('button')].map(
        ({ disabled, textContent }) => [textContent, disabled]
      )
    )
    .toEqual([
      ['Approve', true],
      ['Deny', true],
      ['Always approve', true],
    ]);
});

test('several requests share a card, and the ones left out are denied', async () => {
  const fetch = stubFetch(() => new Response(null, { status: 204 }));

  const { screen } = await renderWithQuery(
    <ApprovalCard
      active
      approvals={['a', 'b', 'c', 'd', 'e', 'f'].map((callId) => ({
        action: 'foo',
        callId,
        summary: [callId],
      }))}
      conversationId={7}
    />
  );

  await screen.getByRole('checkbox', { name: 'b' }).click();
  await screen.getByRole('button', { name: 'Show all 6' }).click();
  await screen.getByRole('checkbox', { name: 'f' }).click();
  await screen.getByRole('button', { name: 'Approve 4' }).click();

  await expect.element(screen.getByText('Approved 4 of 6')).toBeVisible();

  expect(sent(fetch, 'POST')).toEqual([
    [
      'POST',
      '/api/conversations/7/answers',
      JSON.stringify({
        answers: ['a', 'b', 'c', 'd', 'e', 'f'].map((callId) => ({
          answer: callId === 'b' || callId === 'f' ? 'denied' : 'approved',
          callId,
        })),
      }),
    ],
  ]);
});

async function shown(summary: string[]) {
  const { screen } = await renderWithQuery(
    <ApprovalCard
      active
      approvals={[{ action: 'foo', callId: 'baz', summary }]}
      conversationId={7}
    />
  );

  const card = screen.getByRole('group', { name: 'foo' }).element();

  const found = {
    buttons: [...card.querySelectorAll('button')].map(
      ({ dataset, textContent }) => [textContent, dataset.size, dataset.variant]
    ),
    sections: [...(card.firstElementChild?.children ?? [])].map(
      ({ textContent }) => textContent
    ),
  };

  await screen.unmount();

  return found;
}

test('an approval lists its scope above Approve and Deny at equal weight', async () => {
  const buttons = [
    ['Approve', 'sm', 'outline'],
    ['Deny', 'sm', 'outline'],
  ];

  expect([await shown(['bar', 'qux']), await shown([])]).toEqual([
    { buttons, sections: ['Needs youfoo', 'barqux', 'ApproveDeny'] },
    { buttons, sections: ['Needs youfoo', 'ApproveDeny'] },
  ]);
});

import { ToolCards } from '@/components/chat/tool-steps';
import { toolRenderer } from '@/components/tools';
import { ToolConversation } from '@/lib/chat/tool-history';
import { renderWithRouter } from '@/test/helpers';
import { expect, test } from 'vitest';

const stored = {
  conversationId: 1,
  cron: '0 9 * * *',
  description: 'baz',
  enabled: true,
  id: 1,
  lastError: null,
  lastRunAt: null,
  nextRunAt: null,
  prompt: 'qux',
  timezone: 'UTC',
  title: 'quux',
};

async function strip(task: object) {
  const { screen } = await renderWithRouter(() => (
    <ToolConversation value={1}>
      <ToolCards
        call={{
          arguments: {},
          id: 'foo',
          name: 'schedule_create',
          type: 'toolCall',
        }}
        progress={undefined}
        result={{
          details: {
            approval: { action: 'bar', decision: 'approved', summary: [] },
            task: { ...stored, ...task },
          },
          output: '',
          status: 'done',
        }}
        working={false}
      />
    </ToolConversation>
  ));

  const link = screen.getByRole('link');

  await expect.element(link).toHaveAttribute('href', '/scheduled');

  const text = [
    link.element().parentElement?.previousElementSibling?.textContent,
    link.element().textContent,
  ];

  await screen.unmount();

  return text;
}

test('an approved schedule says when it runs and what is next', async () => {
  const now = Date.now();

  expect([
    await strip({ nextRunAt: new Date(now + 2.4 * 3_600_000).toISOString() }),
    await strip({ nextRunAt: new Date(now - 3_600_000).toISOString() }),
    await strip({ enabled: false }),
  ]).toEqual([
    ['baz', 'Next run in 2 hours'],
    ['baz', 'Scheduled'],
    ['baz', 'Paused'],
  ]);
});

test('a deleted schedule does not say when it runs next', async () => {
  const { screen } = await renderWithRouter(() => (
    <>
      {toolRenderer('schedule_delete').preview?.({
        active: false,
        args: {},
        callId: 'foo',
        details: { task: { ...stored, computer: 'mac', enabled: false } },
        history: [],
        output: '',
      })}
    </>
  ));

  await expect.element(screen.getByText('qux')).toBeVisible();

  expect(screen.container.textContent).toBe('bazqux');
});

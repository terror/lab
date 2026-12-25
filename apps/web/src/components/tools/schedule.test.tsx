import { ToolCards } from '@/components/chat/tool-steps';
import { renderWithRouter } from '@/test/helpers';
import { expect, test } from 'vitest';

async function strip(task: object) {
  const { screen } = await renderWithRouter(() => (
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
          task: {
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
            ...task,
          },
        },
        output: '',
        status: 'done',
      }}
      working={false}
    />
  ));

  const link = screen.getByRole('link');

  await expect.element(link).toHaveAttribute('href', '/scheduled');

  const text = link.element().textContent;

  await screen.unmount();

  return text;
}

test('an approved schedule says when it runs next', async () => {
  const now = Date.now();

  expect([
    await strip({ nextRunAt: new Date(now + 2.4 * 3_600_000).toISOString() }),
    await strip({ nextRunAt: new Date(now - 3_600_000).toISOString() }),
    await strip({ enabled: false }),
  ]).toEqual(['Next run in 2 hours', 'baz', 'Paused']);
});

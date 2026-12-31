import { ToolBody } from '@/components/tools';
import { renderWithRouter } from '@/test/helpers';
import { expect, test } from 'vitest';

test.for([
  ['plan_update', { steps: [] }],
  ['project_file_list', { count: 0, files: [] }],
  ['project_list', { count: 0, projects: [] }],
  ['schedule_list', { count: 0, tasks: [] }],
  ['schedule_runs', { count: 0, runs: [], title: 'foo' }],
  ['trash_list', { count: 0, items: [] }],
] as const)('%s says it found nothing', async ([name, details]) => {
  const { screen } = await renderWithRouter(() => (
    <ToolBody
      active={false}
      args={{ steps: [] }}
      callId='foo'
      details={details}
      history={[]}
      name={name}
      output='bar'
    />
  ));

  await expect.element(screen.getByText('bar')).toBeVisible();
});

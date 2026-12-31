import { expect, test } from 'bun:test';

import { WORKSPACE_PATH } from '../account/members';
import app from '../app';
import { extensions } from '../extensions';
import { jobs } from '../jobs';
import { tools } from '../mcp/tools';
import { pipelines } from '../pipelines';
import {
  accountRoutes,
  agentServerTools,
  agentTools,
  hooks,
  jobRules,
  pipelineRules,
  promptSections,
  tasks,
  workspaceRoutes,
} from './rules';

function sorted(items: Iterable<string>) {
  return [...new Set(items)].toSorted();
}

function names(surfaces: Record<string, Iterable<string>>) {
  return Object.entries(surfaces).map(([surface, each]) => [
    surface,
    sorted(each),
  ]);
}

function under(base: string) {
  return Object.keys(workspaceRoutes).map((route) =>
    route.replace(' ', ` ${base}`)
  );
}

test('every route has a rule, at both of its addresses', () => {
  expect(
    sorted(
      app.routes.flatMap(({ method, path }) =>
        method === 'ALL' ? [] : [`${method} ${path}`]
      )
    )
  ).toEqual(
    sorted([
      ...Object.keys(accountRoutes),
      ...under('/api'),
      ...under(WORKSPACE_PATH),
    ])
  );
});

test('everything the agent has or runs has a rule', () => {
  const registered: string[] = [];

  const server = { registerTool: (name: string) => registered.push(name) };

  for (const register of tools) {
    register(server as never, {} as never);
  }

  const found = {
    agentServerTools: registered,
    agentTools: extensions.flatMap((extension) =>
      (extension.tools ?? []).map(({ name }) => name)
    ),
    hooks: extensions.flatMap((extension) =>
      (extension.hooks ?? []).flatMap(({ handlers, task }) =>
        Object.keys(handlers).map(
          (handler) => `${extension.name} ${task}.${handler}`
        )
      )
    ),
    jobs: jobs.map(({ name }) => name),
    pipelines: Object.keys(pipelines),
    promptSections: extensions.flatMap((extension) =>
      (extension.sections ?? []).map(({ key }) => key)
    ),
    tasks: extensions.flatMap((extension) =>
      (extension.tasks ?? []).map(({ definition }) => definition.name)
    ),
  };

  const rules = {
    agentServerTools,
    agentTools,
    hooks,
    jobs: jobRules,
    pipelines: pipelineRules,
    promptSections,
    tasks,
  };

  expect(names(found)).toEqual(
    names(
      Object.fromEntries(
        Object.entries(rules).map(([surface, each]) => [
          surface,
          Object.keys(each),
        ])
      )
    )
  );
});

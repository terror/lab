import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type AssistantMessage,
  type FauxResponseFactory,
  contentText,
  fauxAssistantMessage,
} from '@earendil-works/pi-ai';
import {
  getCurrentSystemMessage,
  getCurrentTools,
} from '@earendil-works/pi-ai/utils/transcript';
import type { JsonObject, ToolExecutionApi } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { templates } from '@lab/harness';
import { expect, onTestFinished, spyOn, test } from 'bun:test';

import { signInAdmin } from '../test/auth';
import {
  anotherWorkspace,
  call,
  chat,
  connectProvider,
  settle,
  toolOutputs,
} from '../test/client';
import { prompts, script, toolCall } from '../test/models';
import { withoutOldKeys } from '../test/old-keys';
import { person, say } from '../test/people';
import { credentials } from './core/credentials';
import * as secrets from './core/credentials';
import { db } from './core/db';
import { toConversationId } from './core/ids';
import * as records from './core/records';
import * as reports from './core/report';
import { images } from './images/tools';
import { location, places } from './places/tools';
import { runTask } from './schedules/scheduler';
import { hiddenTools } from './services';
import { web } from './web/tools';

test('tools are offered only while the service behind them is set up', async () => {
  const headers = await signInAdmin();

  async function offered() {
    const tools = new Set<string>();

    const respond: FauxResponseFactory = ({ messages }) => {
      for (const { name } of getCurrentTools(messages)) {
        tools.add(name);
      }

      return fauxAssistantMessage('foo');
    };

    script(respond);

    await chat(headers, { content: 'foo' });

    return tools;
  }

  prompts.length = 0;

  const before = await offered();

  const [prompt] = prompts;

  for (const id of ['exa', 'geoapify', 'vercel-ai-gateway']) {
    await connectProvider(headers, id);
  }

  const connected = await offered();

  await call(headers, 'DELETE', '/providers/exa');

  const removed = await offered();

  spyOn(reports, 'report').mockImplementation(() => undefined);

  spyOn(secrets, 'apiKey').mockRejectedValue(new Error('foo'));

  const unsure = await offered();

  expect({
    connected: [...connected.difference(before)].toSorted(),
    removed: [...connected.difference(removed)].toSorted(),
    unsure,
    web: prompt?.web,
  }).toEqual({
    connected: [
      'directions',
      'image_generate',
      'location_ask',
      'map_show',
      'place_search',
      'web_search',
    ],
    removed: ['web_search'],
    unsure: connected,
    web: `<web>\n${templates.webPages}\n</web>`,
  });
});

const names = [
  'image_generate',
  'location_ask',
  'map_show',
  'place_search',
  'web_search',
];

const key = async () => ({ key: 'foo', type: 'api_key' as const });

test('chats are offered and told about the tools their own workspace has keys for', async () => {
  const workspaceId = await anotherWorkspace();

  const [first, second] = [credentials(1), credentials(workspaceId)];

  await first.modify('exa', key);
  await second.modify('geoapify', key);

  onTestFinished(async () => {
    await first.delete('exa');
    await second.delete('geoapify');
    await second.delete('vercel-ai-gateway');
  });

  const [owner, member] = await Promise.all([person(), person()]);

  const seen: string[][] = [];

  const look =
    (reply: AssistantMessage): FauxResponseFactory =>
    ({ messages }) => {
      const { artifact_apps: _, ...sections } =
        getCurrentSystemMessage(messages)?.sections ?? {};

      const prompt = Object.values(sections).join('\n');

      const tools = getCurrentTools(messages).map(({ name }) => name);

      const offered = names.filter((name) => tools.includes(name));

      expect(names.filter((name) => prompt.includes(name))).toEqual(offered);

      seen.push(offered);

      return reply;
    };

  const looks = () => look(fauxAssistantMessage('foo'));

  async function run(workspace: number) {
    const [project] = await db
      .insert(schema.project)
      .values({ name: 'foo', ownerId: owner.id, workspaceId: workspace })
      .returning();

    script(
      look(toolCall('delegate', { tasks: [{ prompt: 'foo', title: 'bar' }] })),
      looks(),
      looks()
    );

    const id = await chat(owner.headers, {
      content: 'foo',
      projectId: project!.id,
    });

    const [task] = await db
      .insert(schema.scheduledTask)
      .values({
        cron: '0 9 * * *',
        description: 'foo',
        nextRunAt: new Date(),
        ownerId: owner.id,
        prompt: 'foo',
        timezone: 'UTC',
        title: 'foo',
        workspaceId: workspace,
      })
      .returning();

    script(looks());

    await runTask(task!);
    await settle();

    script(looks());

    await call(owner.headers, 'PUT', `/conversations/${id}/people`, {
      people: [member.id],
    });

    await say(owner, id, '@Lab foo');
    await settle(id);

    return { id, seen: seen.splice(0) };
  }

  const before = await run(1);

  const after = await run(workspaceId);

  await second.delete('geoapify');
  await second.modify('vercel-ai-gateway', key);

  script(looks());

  await say(owner, after.id, '@Lab foo');
  await settle(after.id);

  expect({ after: after.seen, before: before.seen, changed: seen }).toEqual({
    after: [
      ['location_ask', 'map_show', 'place_search'],
      [],
      ['location_ask', 'map_show', 'place_search'],
      ['location_ask', 'map_show', 'place_search'],
      ['map_show', 'place_search'],
    ],
    before: Array.from({ length: 5 }, () => ['web_search']),
    changed: [['image_generate']],
  });
});

const scripted = (offered: boolean) =>
  expect.stringMatching(
    new RegExp(
      `^Script completed\\nWall time \\d+\\.\\d seconds\\nOutput:\\n${offered}$`
    )
  );

test('a tool the workspace has no key for refuses to run', async () => {
  const { headers } = await person();

  script(
    toolCall('web_search', { query: 'foo' }),
    toolCall('codemode', { code: "return 'web_search' in tools;" }),
    fauxAssistantMessage('foo')
  );

  expect(
    await toolOutputs(headers, await chat(headers, { content: 'foo' }))
  ).toEqual([
    '<harness>\n[error] Tool call blocked: web_search isn’t set up in this workspace.\n</harness>',
    scripted(false),
  ]);
});

test('a failed lookup hides no tools and keeps what the prompt says about them', async () => {
  const owner = await person();

  const seen: { offered: boolean; scripts: string | undefined }[] = [];

  const look =
    (reply: AssistantMessage): FauxResponseFactory =>
    ({ messages }) => {
      seen.push({
        offered: getCurrentTools(messages).some(
          ({ name }) => name === 'web_search'
        ),
        scripts:
          getCurrentSystemMessage(messages)?.sections?.codemode ?? undefined,
      });

      return reply;
    };

  script(
    look(fauxAssistantMessage('foo')),
    look(toolCall('web_search', { query: 'foo' })),
    toolCall('codemode', { code: "return 'web_search' in tools;" }),
    fauxAssistantMessage('foo')
  );

  const id = await chat(owner.headers, { content: 'foo' });

  spyOn(reports, 'report').mockImplementation(() => undefined);

  spyOn(secrets, 'apiKey').mockRejectedValue(new Error('foo'));

  await say(owner, id, 'foo');
  await settle(id);

  const scripts = expect.not.stringContaining('web_search');

  expect({ outputs: await toolOutputs(owner.headers, id), seen }).toEqual({
    outputs: ['foo', scripted(true)],
    seen: [
      { offered: false, scripts },
      { offered: true, scripts: seen[0]!.scripts },
    ],
  });
});

test('a failed lookup is reported', async () => {
  const error = new Error('foo');

  const reported = spyOn(reports, 'report').mockImplementation(() => undefined);

  const id = toConversationId(1);

  spyOn(records, 'requireChat').mockResolvedValue({
    id,
    ownerId: 'foo',
    workspaceId: 1,
  });

  spyOn(secrets, 'apiKey').mockRejectedValue(error);

  expect({
    hidden: await hiddenTools(id, 'show'),
    reported: reported.mock.calls,
  }).toEqual({
    hidden: new Set(),
    reported: [[error]],
  });
});

test('each tool that needs a key checks the one of its own workspace', async () => {
  await withoutOldKeys();

  const workspaceId = await anotherWorkspace();

  const first = credentials(1);

  const connected = ['exa', 'exa-free', 'geoapify', 'vercel-ai-gateway'];

  for (const id of connected) {
    await first.modify(id, key);
  }

  onTestFinished(async () => {
    for (const id of connected) {
      await first.delete(id);
    }
  });

  const owner = await person();

  const [project] = await db
    .insert(schema.project)
    .values({ name: 'foo', ownerId: owner.id, workspaceId })
    .returning();

  const fetched = spyOn(globalThis, 'fetch').mockRejectedValue(
    new Error('bar')
  );

  const id = await chat(owner.headers, {
    content: 'foo',
    projectId: project!.id,
  });

  const api = {
    conversationId: id,
    memo: async () => undefined,
  } as unknown as ToolExecutionApi;

  const calls: Record<string, JsonObject> = {
    directions: { mode: 'walk', places: ['foo', 'bar'] },
    image_generate: { name: 'foo', prompt: 'foo' },
    location_ask: {},
    map_show: { places: ['foo'] },
    place_search: { query: 'foo' },
    web_search: { query: 'foo' },
  };

  const tools = [images, location, places, web].flatMap((extension) =>
    (extension.tools ?? []).filter(({ name }) => name in calls)
  );

  async function outputs() {
    const results = await Promise.all(
      tools.map(async (tool) => {
        const { output } = await tool.execute(
          calls[tool.name],
          api,
          BACKGROUND_CONTEXT
        );

        return [tool.name, contentText(output ?? '', '')];
      })
    );

    return Object.fromEntries(results);
  }

  const missing = await outputs();

  spyOn(secrets, 'apiKey').mockRejectedValue(new Error('foo'));

  const unsure = await outputs();

  const maps =
    "Maps aren't set up. The user can add a Geoapify key in Settings → Providers.";

  expect({ fetched: fetched.mock.calls, missing, unsure }).toEqual({
    fetched: [],
    missing: {
      directions: maps,
      image_generate:
        "Image generation isn't set up. The user can add a Vercel AI Gateway key in Settings → Providers.",
      location_ask: maps,
      map_show: maps,
      place_search: maps,
      web_search:
        "Web search isn't set up. The user can add a search provider in Settings → Providers.",
    },
    unsure: Object.fromEntries(Object.keys(calls).map((name) => [name, 'foo'])),
  });
});

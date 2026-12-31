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
import { templates } from '@lab/harness';
import { expect, spyOn, test } from 'bun:test';

import { signInAdmin } from '../test/auth';
import {
  call,
  chat,
  connectProvider,
  settle,
  toolOutputs,
} from '../test/client';
import { prompts, script, toolCall } from '../test/models';
import { person, say } from '../test/people';
import * as secrets from './core/credentials';
import * as reports from './core/report';
import { images } from './images/tools';
import { location, places } from './places/tools';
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

const scripted = (offered: boolean) =>
  expect.stringMatching(
    new RegExp(
      `^Script completed\\nWall time \\d+\\.\\d seconds\\nOutput:\\n${offered}$`
    )
  );

test('a tool without a key refuses to run', async () => {
  const { headers } = await person();

  script(
    toolCall('web_search', { query: 'foo' }),
    toolCall('codemode', { code: "return 'web_search' in tools;" }),
    fauxAssistantMessage('foo')
  );

  expect(
    await toolOutputs(headers, await chat(headers, { content: 'foo' }))
  ).toEqual([
    '<harness>\n[error] Tool call blocked: web_search isn’t set up.\n</harness>',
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

  spyOn(secrets, 'apiKey').mockRejectedValue(error);

  expect({
    hidden: await hiddenTools('show'),
    reported: reported.mock.calls,
  }).toEqual({
    hidden: new Set(),
    reported: [[error]],
  });
});

test('each tool that needs a key says when there is none', async () => {
  const fetched = spyOn(globalThis, 'fetch').mockRejectedValue(
    new Error('bar')
  );

  const id = await chat((await person()).headers, { content: 'foo' });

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

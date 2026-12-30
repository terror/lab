import {
  type FauxResponseFactory,
  fauxAssistantMessage,
} from '@earendil-works/pi-ai';
import { getCurrentTools } from '@earendil-works/pi-ai/utils/transcript';
import { expect, test } from 'bun:test';

import { signInAdmin } from '../test/auth';
import { call, chat, connectProvider } from '../test/client';
import { prompts, script } from '../test/models';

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

  expect({
    connected: [...connected.difference(before)].toSorted(),
    removed: [...connected.difference(removed)].toSorted(),
    web: prompt?.web,
  }).toEqual({
    connected: [
      'directions',
      'image_generate',
      'location_ask',
      'map_show',
      'place_search',
      'web_fetch',
      'web_search',
    ],
    removed: ['web_fetch', 'web_search'],
    web: '<web>\nYou can’t search the web or open pages, because it isn’t set up. If someone asks for that, tell them the admin can add an Exa key in Settings → Providers.\n</web>',
  });
});

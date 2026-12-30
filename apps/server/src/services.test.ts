import {
  type FauxResponseFactory,
  fauxAssistantMessage,
} from '@earendil-works/pi-ai';
import { getCurrentTools } from '@earendil-works/pi-ai/utils/transcript';
import { templates } from '@lab/harness';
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
      'web_search',
    ],
    removed: ['web_search'],
    web: `<web>\n${templates.webPages}\n</web>`,
  });
});

import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { afterEach, expect, spyOn, test } from 'bun:test';
import { and, asc, eq, inArray } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import {
  call,
  chat,
  connectProvider,
  hangingFetch,
  settle,
  stopsQuickly,
  toolDetails,
  toolOutputs,
  upload,
} from '../../test/client';
import { png, shownImages } from '../../test/computer';
import { prompts, script, toolCall } from '../../test/models';
import { pictureSite, servePictures } from '../../test/pictures';
import { db } from '../core/db';
import { env } from '../env';

afterEach(async () => {
  await db.delete(schema.workspace);
});

function image(usage?: object) {
  return Response.json({
    choices: [
      {
        message: {
          content: 'foo',
          images: [
            {
              image_url: { url: 'data:image/png;base64,Zm9v' },
              type: 'image_url',
            },
          ],
        },
      },
    ],
    usage,
  });
}

function url(input: string | Request | URL) {
  return new URL(input instanceof Request ? input.url : input);
}

function listedModel(id: string, overrides: object = {}) {
  return {
    id,
    modalities: { output: ['text', 'image'] },
    name: id,
    pricing: {
      image_dimension_quality_pricing: [{ cost: '0.5', size: 'default' }],
    },
    type: 'language',
    ...overrides,
  };
}

async function respond(input: string | Request | URL, replies: Response[]) {
  if (url(input).pathname === '/v1/models') {
    return Response.json({
      data: [
        listedModel(env.LAB_IMAGE_MODEL),
        listedModel('foo', { released: 1 }),
        listedModel('bar', { type: 'image' }),
        listedModel('baz', { modalities: { output: ['text'] } }),
        listedModel('qux', { pricing: {} }),
      ],
    });
  }

  return replies.shift() ?? Response.json({}, { status: 500 });
}

function stubGateway(...replies: Response[]) {
  return spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign((input: string | Request | URL) => respond(input, replies), {
      preconnect: fetch.preconnect,
    })
  );
}

const model = {
  id: 'anthropic/claude-haiku-5.5',
  provider: 'vercel-ai-gateway',
};

function picture(name: string) {
  return { data: 'Zm9v', mimeType: 'image/png', name, type: 'image' };
}

function generate(images: Record<string, number[]> = {}) {
  return toolCall('image_generate', { name: 'foo', prompt: 'bar', ...images });
}

async function latestLibraryId(headers: Headers): Promise<number> {
  const { body } = await call(headers, 'GET', '/library');

  return body.items[0].id;
}

test('the agent creates and edits images that land in the library', async () => {
  const headers = await signIn();

  const gateway = stubGateway(
    image({ completion_tokens: 2, cost: 0.04, prompt_tokens: 1 }),
    image()
  );

  prompts.length = 0;

  script(
    toolCall('image_generate', { name: 'foo', prompt: 'bar' }),
    fauxAssistantMessage('baz')
  );

  const missing = await chat(headers, { content: 'foo' });

  await connectProvider(await signInAdmin(), 'vercel-ai-gateway');

  script(
    toolCall('image_generate', { name: 'foo.png', prompt: 'bar' }),
    fauxAssistantMessage('baz')
  );

  const created = await chat(headers, { content: 'foo' });

  const source = await latestLibraryId(headers);

  script(
    toolCall('image_generate', {
      images: [source],
      name: 'baz',
      prompt: 'qux',
    }),
    fauxAssistantMessage('baz')
  );

  const edited = await chat(headers, { content: 'foo' });

  const { body } = await call(headers, 'GET', '/library');

  const [, edit] = gateway.mock.calls.flatMap(([input, init]) =>
    url(input).pathname === '/v1/chat/completions' ? [init] : []
  );

  expect({
    edit: {
      authorization: new Headers(edit?.headers).get('authorization'),
      body: typeof edit?.body === 'string' ? JSON.parse(edit.body) : null,
    },
    library: body.items.map(
      ({ id, kind, mimeType, name, size }: Record<string, unknown>) => ({
        id,
        kind,
        mimeType,
        name,
        size,
      })
    ),
    outputs: [
      await toolOutputs(headers, missing),
      await toolOutputs(headers, created),
      await toolOutputs(headers, edited),
    ],
    sections: [prompts[0]?.images, prompts.at(-1)?.images],
    usage: await db
      .select({
        cost: schema.usageEvent.cost,
        input: schema.usageEvent.input,
        model: schema.usageEvent.model,
        output: schema.usageEvent.output,
        provider: schema.usageEvent.provider,
      })
      .from(schema.usageEvent)
      .where(
        and(
          inArray(schema.usageEvent.conversationId, [created, edited]),
          eq(schema.usageEvent.kind, 'image')
        )
      )
      .orderBy(asc(schema.usageEvent.id)),
  }).toEqual({
    edit: {
      authorization: 'Bearer qux',
      body: {
        messages: [
          {
            content: [
              { text: 'qux', type: 'text' },
              {
                image_url: { url: 'data:image/png;base64,Zm9v' },
                type: 'image_url',
              },
            ],
            role: 'user',
          },
        ],
        modalities: ['text', 'image'],
        model: 'google/gemini-nano-banana-3',
      },
    },
    library: [
      {
        id: body.items[0].id,
        kind: 'image',
        mimeType: 'image/png',
        name: 'baz.png',
        size: 3,
      },
      {
        id: source,
        kind: 'image',
        mimeType: 'image/png',
        name: 'foo.png',
        size: 3,
      },
    ],
    outputs: [
      [
        "Image generation isn't set up. The user can add a Vercel AI Gateway key in Settings → Providers.",
      ],
      [`Saved foo.png to the library as id ${source}.`],
      [`Saved baz.png to the library as id ${body.items[0].id}.`],
    ],
    sections: [
      undefined,
      "<images>\nYou can create images with image_generate. To edit or combine images, pass their library ids, which library_search finds. Each image is saved to the user's library and shown in the chat.\n</images>",
    ],
    usage: [
      {
        cost: 0.04,
        input: 1,
        model: 'google/gemini-nano-banana-3',
        output: 2,
        provider: 'vercel-ai-gateway',
      },
      {
        cost: 0.5,
        input: 0,
        model: 'google/gemini-nano-banana-3',
        output: 0,
        provider: 'vercel-ai-gateway',
      },
    ],
  });
});

async function save(by: Headers, id: string) {
  return (await call(by, 'PUT', '/workspace/image-model', { id })).status;
}

test('images are made with the model the admin chose', async () => {
  const admin = await signInAdmin();
  const headers = await signIn();

  const choices = () => call(admin, 'GET', '/workspace/image-models');

  const gateway = stubGateway(image());

  const missing = await choices();

  await connectProvider(admin, 'vercel-ai-gateway');

  const before = await choices();

  const statuses = [
    await save(headers, 'foo'),
    await save(admin, 'bar'),
    await save(admin, 'foo'),
  ];

  const after = await choices();

  script(generate(), fauxAssistantMessage('baz'));

  const id = await chat(headers, { content: 'foo' });

  const requested = gateway.mock.calls.flatMap(([input, init]) =>
    url(input).pathname === '/v1/chat/completions' &&
    typeof init?.body === 'string'
      ? [JSON.parse(init.body).model]
      : []
  );

  const [used] = await db
    .select({ cost: schema.usageEvent.cost, model: schema.usageEvent.model })
    .from(schema.usageEvent)
    .where(
      and(
        eq(schema.usageEvent.conversationId, id),
        eq(schema.usageEvent.kind, 'image')
      )
    );

  gateway.mockImplementation(
    Object.assign(async () => new Response('foo', { status: 500 }), {
      preconnect: fetch.preconnect,
    })
  );

  const models = [
    { id: 'foo', name: 'foo', price: 0.5 },
    { id: env.LAB_IMAGE_MODEL, name: env.LAB_IMAGE_MODEL, price: 0.5 },
  ];

  expect({
    after,
    before,
    broken: await choices(),
    missing,
    requested,
    statuses,
    used,
  }).toEqual({
    after: { body: { chosen: 'foo', models }, status: 200 },
    before: { body: { chosen: env.LAB_IMAGE_MODEL, models }, status: 200 },
    broken: { body: { error: 'Unable to load image models' }, status: 502 },
    missing: {
      body: { chosen: env.LAB_IMAGE_MODEL, models: [] },
      status: 200,
    },
    requested: ['foo'],
    statuses: [403, 400, 204],
    used: { cost: 0.5, model: 'foo' },
  });
});

test('image generation reports gateway errors and stops at the spend limit', async () => {
  const headers = await signIn();

  stubGateway(
    new Response(null, { status: 401 }),
    Response.json({ error: { message: 'foo' } }, { status: 400 }),
    new Response('foo', { status: 500 }),
    Response.json({ choices: [{ message: { content: 'bar' } }] }),
    image({ completion_tokens: 0, cost: 0.04, prompt_tokens: 0 })
  );

  await connectProvider(await signInAdmin(), 'vercel-ai-gateway');

  script(
    generate(),
    generate(),
    generate(),
    generate(),
    generate({ images: [1_000_000] }),
    generate(),
    () => {
      env.LAB_MONTHLY_LIMIT = 0.01;

      return generate();
    }
  );

  const id = await chat(headers, { content: 'foo' });

  const saved = await latestLibraryId(headers);

  expect(await toolOutputs(headers, id)).toEqual([
    'The Vercel AI Gateway rejected the API key. The user can update it in Settings → Providers.',
    'Image generation failed (400): foo',
    'Image generation failed (500).',
    'The image model returned no image: bar',
    'No library image has the id 1000000.',
    `Saved foo.png to the library as id ${saved}.`,
    'You’ve used this month’s $0.01 limit. Ask the admin to raise it.',
  ]);
});

test('an image that could not be stored is not paid for', async () => {
  const headers = await signIn();

  const usage = { completion_tokens: 0, cost: 0.04, prompt_tokens: 0 };

  stubGateway(image(usage), image(usage));

  await connectProvider(await signInAdmin(), 'vercel-ai-gateway');

  script(generate(), () => {
    env.LAB_STORAGE_LIMIT = 0.000_001;

    return generate();
  });

  const id = await chat(headers, { content: 'foo' });

  expect({
    outputs: (await toolOutputs(headers, id)).slice(1),
    paid: await db.$count(
      schema.usageEvent,
      and(
        eq(schema.usageEvent.conversationId, id),
        eq(schema.usageEvent.kind, 'image')
      )
    ),
  }).toEqual({
    outputs: [
      'You’ve used your 0.000001 MB of storage. Delete chats with files and empty the Trash to free up space.',
    ],
    paid: 1,
  });
});

test('a picture Lab saves counts once and frees its space with its chat', async () => {
  const headers = await signIn();

  stubGateway(image());

  await connectProvider(await signInAdmin(), 'vercel-ai-gateway');

  script(generate(), fauxAssistantMessage('baz'));

  const id = await chat(headers, { content: 'foo' });

  env.LAB_STORAGE_LIMIT = 0.000_006;

  const statuses = [
    (await upload(headers)).status,
    (await upload(headers)).status,
  ];

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);

  statuses.push((await upload(headers)).status, (await upload(headers)).status);

  expect(statuses).toEqual([201, 413, 201, 413]);
});

test('stopping a chat cancels its image generation', async () => {
  const headers = await signIn();

  await connectProvider(await signInAdmin(), 'vercel-ai-gateway');

  const started = hangingFetch();

  script(generate());

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  const signal = await started;

  await stopsQuickly(headers, body.id);

  await settle(body.id);

  expect({
    aborted: signal?.aborted,
    outputs: await toolOutputs(headers, body.id),
  }).toEqual({
    aborted: true,
    outputs: ['<harness>\n[error] Tool image_generate was aborted\n</harness>'],
  });
});

test('a shared chat lists its images so they can be edited', async () => {
  const headers = await signIn();

  const member = await call(await signIn(), 'GET', '/auth/get-session');

  const gateway = stubGateway(image());

  await connectProvider(await signInAdmin(), 'vercel-ai-gateway');

  await chat(headers, { attachments: [picture('foo')], content: 'foo', model });

  prompts.length = 0;

  script(() => {
    const [, id] = /\[(\d+)\] bar\b/.exec(prompts[0]?.images ?? '') ?? [];

    return generate({ images: [Number(id)] });
  }, fauxAssistantMessage('baz'));

  const id = await chat(headers, {
    attachments: [picture('bar')],
    content: '@Lab foo',
    model,
    people: [member.body.user.id],
  });

  const { body } = await call(headers, 'GET', '/library');

  const [edited, source] = body.items as { id: number }[];

  expect({
    edits: gateway.mock.calls.filter(
      ([input]) => url(input).pathname === '/v1/chat/completions'
    ).length,
    outputs: await toolOutputs(headers, id),
    section: prompts[0]?.images,
  }).toEqual({
    edits: 1,
    outputs: [`Saved foo.png to the library as id ${edited?.id}.`],
    section: `<images>\nYou can create images with image_generate. To edit or combine images, pass their library ids. The newest images in this chat are [${source?.id}] bar. Each image is saved to the user's library and shown in the chat.\n</images>`,
  });
});

test('images from the web are shown and land in the library', async () => {
  const headers = await signIn();

  servePictures(() => new Response(png));

  const seen: string[] = [];

  script(
    toolCall('image_show', { name: 'foo', url: `${pictureSite}/foo` }),
    toolCall('image_show', { name: 'bar', url: `${pictureSite}/bar` }),
    shownImages(seen)
  );

  const id = await chat(headers, { content: `${pictureSite}/foo` });

  const { items } = (await call(headers, 'GET', '/library')).body;

  const [saved] = items;

  expect({
    details: (await toolDetails(headers, id))[0],
    items: items.length,
    outputs: await toolOutputs(headers, id),
    seen,
  }).toEqual({
    details: {
      domain: '192.0.2.1',
      libraryId: saved.id,
      mimeType: 'image/png',
      name: 'foo.png',
      size: png.byteLength,
      uploadId: saved.upload.id,
    },
    items: 1,
    outputs: [
      `Showed foo.png and saved it to the library as id ${saved.id}.`,
      'Not shown, because this address didn’t come from the user, a search result, or a page read in this chat. Find one with web_search, or read a page with images set to true.',
    ],
    seen: [`image/png ${png.toString('base64')}`],
  });
});

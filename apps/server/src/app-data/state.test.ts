import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  artifactChat,
  call,
  entries,
  settle,
  toolOutputs,
} from '../../test/client';
import { prompts, script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { conversationOwner } from '../core/records';
import { env } from '../env';
import { changeValue } from './state';

test('artifact state is saved for its owner and read by the agent', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const state = `/conversations/${id}/artifacts/bar/state`;

  await call(headers, 'PUT', `${state}?key=foo`, { value: '{"done":true}' });
  await call(headers, 'PUT', `${state}?key=bar`, { value: '1' });
  await call(headers, 'PUT', `${state}?key=bar`, { value: '2' });
  await call(headers, 'PUT', `${state}?key=baz`, { value: '3' });
  await call(headers, 'DELETE', `${state}?key=baz`);

  script(
    toolCall('artifact_state_read', { id: 'bar' }),
    toolCall('artifact_state_read', { id: 'qux' }),
    fauxAssistantMessage('done')
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'foo',
  });

  await settle(id);

  expect({
    agent: (await toolOutputs(headers, id)).slice(1),
    deleted: await call(headers, 'GET', `${state}?key=baz`),
    missing: await call(
      headers,
      'GET',
      `/conversations/${id}/artifacts/qux/state?key=foo`
    ),
    other: await call(await signIn(), 'GET', `${state}?key=bar`),
    prompt: prompts.at(-1)?.artifact_apps,
    saved: await call(headers, 'GET', `${state}?key=bar`),
  }).toEqual({
    agent: [
      '"Baz" (bar) saved:\n\nbar: 2\nfoo: {"done":true}',
      'No artifact has the id "qux".',
    ],
    deleted: { body: { value: null }, status: 200 },
    missing: { body: { error: 'App not found' }, status: 404 },
    other: { body: { error: 'Conversation not found' }, status: 404 },
    prompt:
      "<artifact_apps>\nArtifacts can save data on the server that survives reloads; use it instead of localStorage, which artifacts cannot use. Several people and screens can have an artifact open at once, so draw saved data in lab.store.watch(key, (value) => …), which runs with the saved JSON value or null when the artifact opens and again on every change, here or on another screen. Change it with await lab.store.update(key, (value) => next), which runs your function on the newest value, so nobody loses what they added; the function can run more than once, so only work out the new value in it. Give the items of a list an id, and keep what one person is looking at, such as a tab or a filter, in a variable instead. await lab.store.get(key) reads a value once, await lab.store.set(key, value) replaces it, and await lab.store.delete(key) removes it, with up to 100 keys of up to 100,000 characters each per artifact. Use artifact_state_read to see what an artifact saved, for example to answer questions about what the user tracked in it, and artifact_state_update to change that for them, such as adding an item to a list. From a click handler, await lab.ask(prompt) sends a prompt to a fast model in the background and returns its text reply; that model sees only the prompt, not the chat, and each call costs the user money, so use it for things the user asks for, like a hint, feedback, or generated content.\n\nFor the weather, await lab.weather({ latitude, longitude }) gives the live forecast for a place: now with temperature, feelsLike, humidity, rain, wind, condition, icon and time; hours, the next 24, each with time, temperature, rainChance, condition and icon; and days, the next 7, each with date, high, low, rainChance, condition, icon, sunrise and sunset. An icon is a name for data-lucide, times are local to the place, and values are in °C, km/h and mm, or °F, mph and inches with units: 'imperial'. Call it when the artifact opens and again every 30 minutes, say so in the artifact when it fails, and end with a small muted “Weather from Open-Meteo”. An artifact can't find out where the user is, so when they want the weather where they are, ask with location_ask first, or for their city if you can't, and write the coordinates in.\n\nFor exchange rates, await lab.rates({ base: 'CAD', to: ['USD', 'EUR'], days: 30 }) gives rates, what one unit of base is worth in each currency, the date they are from, and history, a list of { date, rates } for up to the last 365 days, or an empty one without days. They change once each working day, so they are for conversions and trends, not trading. End with a small muted “Rates from Frankfurter”.\n\nFor public holidays, await lab.holidays({ country: 'CA', region: 'CA-QC', year: 2027 }) lists them with date, name, localName and regions, which is empty when the whole country has it. Leave region out for every region, and read the next year too when the artifact counts down to one.\n\nFor other live data, such as prices or scores, an artifact reads addresses the user approved. Create the artifact, then call artifact_source_add, if you have it, with a name and an exact https address that answers with JSON and needs no key. It returns the start of the answer, so update the artifact if that isn't what you expected. The artifact reads it with lab.source(name, ({ data, at, error }) => …), which runs when the artifact opens and again after every refresh: data is the parsed JSON, or null until there is some; at is when it was read, or null; and error says why the last try failed, or is null. Write data into the page as text, never as HTML, show when it is from, and keep showing it when there is an error. The address can't change with what someone types or picks, but {today} and {today-30} in it become dates. For crypto prices, use https://api.coinpaprika.com/v1/tickers/btc-bitcoin every 10 minutes, or the same with /historical?start={today-30}&interval=1d after it for a daily chart, and end with a small muted “Powered by CoinPaprika” that links to https://coinpaprika.com.\n\nWhen no such address has the data, save what you looked up, show when it is from, and offer a scheduled task that keeps it fresh with artifact_state_update.\n</artifact_apps>",
    saved: { body: { value: '2' }, status: 200 },
  });
});

function change(args: object) {
  return toolCall('artifact_state_update', { id: 'bar', key: 'foo', ...args });
}

test('Lab changes what an artifact saved', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const state = `/conversations/${id}/artifacts/bar/state?key=foo`;

  await call(headers, 'PUT', state, { value: '["foo"]' });

  const edits = [{ new: '"foo","bar"', old: '"foo"' }];

  script(
    change({ edits }),
    change({ edits: [{ new: '', old: ']' }] }),
    change({ edits: [{ new: '', old: 'baz' }] }),
    change({ edits, key: 'qux' }),
    change({ key: 'qux', value: '1' }),
    change({ value: 'x' }),
    change({ edits, value: '1' }),
    change({ edits, id: 'qux' }),
    fauxAssistantMessage('done')
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'foo',
  });

  await settle(id);

  expect({
    agent: (await toolOutputs(headers, id)).slice(1),
    saved: (await call(headers, 'GET', state)).body,
  }).toEqual({
    agent: [
      'Changed "foo" in "Baz" (bar).',
      'The new value is not valid JSON.',
      'Edit 1 must match exactly once, but its old text matches 0 times.',
      '"Baz" has nothing saved under "qux".',
      'Changed "qux" in "Baz" (bar).',
      'The new value is not valid JSON.',
      'Pass either edits or value, not both. To replace the whole value, call this again with value and leave edits out.',
      'No artifact has the id "qux".',
    ],
    saved: { value: '["foo","bar"]' },
  });
});

test('a change to artifact state starts again from what someone else just saved', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const ownerId = (await conversationOwner(id)) ?? '';

  const people = { ownerId, userId: ownerId };

  const changes = ['bar', 'baz', 'qux'].map((item) =>
    changeValue(people, id, 'bar', 'foo', (value) => ({
      value: `${value ?? ''} ${item}`,
    }))
  );

  await Promise.all(changes);

  const { body } = await call(
    headers,
    'GET',
    `/conversations/${id}/artifacts/bar/state?key=foo`
  );

  expect(body.value.split(' ').toSorted()).toEqual(['', 'bar', 'baz', 'qux']);
});

test('artifact state stops at its key, length, and storage limits', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const state = `/conversations/${id}/artifacts/bar/state`;

  const ownerId = (await conversationOwner(id)) ?? '';

  await db.insert(schema.artifactState).values(
    Array.from({ length: 100 }, (_, index) => ({
      artifactId: 'bar',
      conversationId: id,
      key: String(index),
      ownerId,
      value: '',
    }))
  );

  const save = (key: string, value: string) =>
    call(headers, 'PUT', `${state}?key=${key}`, { value });

  env.LAB_STORAGE_LIMIT = 0.000_5;

  expect({
    full: await save('foo', ''),
    grown: await save('0', 'x'.repeat(1_000)),
    long: await save('0', 'x'.repeat(100_001)),
    replaced: await save('0', 'foo'),
  }).toEqual({
    full: {
      body: { error: 'An app can save up to 100 keys.' },
      status: 400,
    },
    grown: {
      body: {
        error:
          'You’ve used your 0.0005 MB of storage. Delete chats with files and empty the Trash to free up space.',
      },
      status: 413,
    },
    long: {
      body: {
        error: 'Too big: expected string to have <=100000 characters',
      },
      status: 400,
    },
    replaced: { body: null, status: 204 },
  });
});

test('concurrent saves cannot go over the key limit together', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const ownerId = (await conversationOwner(id)) ?? '';

  await db.insert(schema.artifactState).values(
    Array.from({ length: 99 }, (_, index) => ({
      artifactId: 'bar',
      conversationId: id,
      key: String(index),
      ownerId,
      value: '',
    }))
  );

  const statuses = await Promise.all(
    Array.from(
      { length: 5 },
      async (_, index) =>
        (
          await call(
            headers,
            'PUT',
            `/conversations/${id}/artifacts/bar/state?key=foo${index}`,
            { value: '' }
          )
        ).status
    )
  );

  expect({
    keys: await db.$count(
      schema.artifactState,
      eq(schema.artifactState.conversationId, id)
    ),
    statuses: statuses.toSorted((a, b) => a - b),
  }).toEqual({ keys: 100, statuses: [204, 400, 400, 400, 400] });
});

test('a retried reply keeps the data its artifacts saved', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  await call(
    headers,
    'PUT',
    `/conversations/${id}/artifacts/bar/state?key=foo`,
    {
      value: 'x'.repeat(300),
    }
  );

  const reply = (await entries(headers, id))
    .filter(({ model }) => model?.[0]?.role === 'assistant')
    .at(-1);

  const retry = async () => {
    const { body: branch, status } = await call(
      headers,
      'POST',
      `/conversations/${id}/branches`,
      { entryId: reply?.id, kind: 'retry' }
    );

    if (status !== 201) {
      return { body: branch, status };
    }

    await settle(branch.id);

    return call(
      headers,
      'GET',
      `/conversations/${branch.id}/artifacts/bar/state?key=foo`
    );
  };

  script(fauxAssistantMessage('bar'));

  const kept = await retry();

  env.LAB_STORAGE_LIMIT = 0.000_9;

  expect({ full: await retry(), kept }).toEqual({
    full: {
      body: {
        error:
          'You’ve used your 0.0009 MB of storage. Delete chats with files and empty the Trash to free up space.',
      },
      status: 413,
    },
    kept: { body: { value: 'x'.repeat(300) }, status: 200 },
  });
});

test('names, keys and values with null characters are refused', async () => {
  const headers = await signIn();

  const app = `/conversations/${await artifactChat(headers)}/artifacts/bar`;

  const nul = '%00';

  expect([
    await call(headers, 'GET', `${app}/sources/foo${nul}`),
    await call(headers, 'DELETE', `${app}/sources/foo${nul}`),
    await call(headers, 'GET', `${app}/state?key=foo${nul}`),
    await call(headers, 'PUT', `${app}/state?key=foo`, { value: 'bar\0' }),
    await call(headers, 'PATCH', `${app}/state?key=foo`, {
      base: null,
      value: 'bar\0',
    }),
  ]).toEqual(
    Array.from({ length: 5 }, () => ({
      body: { error: 'Text can’t have null characters' },
      status: 400,
    }))
  );
});

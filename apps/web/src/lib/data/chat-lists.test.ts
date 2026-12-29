import { fetchedPaths, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { expect, test } from 'vitest';

import { loadSidebar } from './chat-lists';
import {
  type ConversationSort,
  conversationsQueryOptions,
  pinned,
  recent,
} from './conversations';
import { queryClient } from './query-client';

function lists(sort: ConversationSort) {
  return ['recent', 'pinned'].map(
    (filter) => `/api/conversations?filter=${filter}&sort=${sort}`
  );
}

function saved(chatSort: ConversationSort) {
  return Response.json({ preferences: { ...defaultPreferences, chatSort } });
}

test.each<[string, Response, ConversationSort, string[]]>([
  ['is still right', saved('created'), 'created', []],
  ['has changed', saved('activity'), 'activity', lists('activity')],
  ['is unknown', new Response(null, { status: 500 }), 'created', []],
])(
  'the chat lists load in the last order at once when it %s',
  async (_, reply, shown, late) => {
    queryClient.clear();

    window.localStorage.setItem('lab:user', '"bar"');
    window.localStorage.setItem(
      'lab:bar:preferences',
      '{"chatSort":"created"}'
    );

    const preferences = Promise.withResolvers<Response>();

    const fetch = stubFetch(({ pathname }) =>
      pathname === '/api/preferences'
        ? preferences.promise
        : Response.json({ conversations: [], next: null })
    );

    const loading = loadSidebar();

    const early = [
      ...lists('created'),
      '/api/conversations/people',
      '/api/conversations/shared',
      '/api/preferences',
    ];

    await expect.poll(() => fetchedPaths(fetch)).toEqual(early);

    preferences.resolve(reply);

    await loading;

    expect(fetchedPaths(fetch)).toEqual([...early, ...late]);

    const loaded = {
      pageParams: [undefined],
      pages: [{ conversations: [], next: null }],
    };

    expect(
      [recent, pinned].map((scope) =>
        queryClient.getQueryData(
          conversationsQueryOptions(scope, shown).queryKey
        )
      )
    ).toEqual([loaded, loaded]);
  }
);

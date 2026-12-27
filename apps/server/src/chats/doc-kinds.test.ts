import { AgentDoc, InboxDoc, LiveDoc } from '@earendil-works/pi-durable';
import { expect, test } from 'bun:test';

import { docKinds } from '../schemas';

test('the chat state documents keep the names the web reads', () => {
  expect({
    agent: AgentDoc.definition.kind,
    inbox: InboxDoc.definition.kind,
    live: LiveDoc.definition.kind,
  }).toEqual(docKinds);
});

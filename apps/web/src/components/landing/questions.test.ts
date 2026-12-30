import { expect, test } from 'vitest';

import { topicOf } from './questions';

test('a typed question gets the closest answer', () => {
  const cases = {
    'Is my account safe?': 'data',
    'Do you sell my account data?': 'data',
    'Do you share my data?': 'data',
    'Are my chats private?': 'who',
    'Who sees my chats?': 'who',
    'How do I get an invite?': 'invite',
    'Can I get in?': 'door',
    'Who made this?': 'maker',
    'Who runs this?': 'maker',
    'How much is it?': 'lost',
    'What do you remember about me?': 'memory',
    'Do you remember things?': 'memory',
    'Can you read my email?': 'email',
    'Can you run code?': 'computer',
    'Can you make a picture?': 'image',
    'Can I use it on my phone?': 'phone',
    'Is there an app for iPhone?': 'phone',
    'Can I use it on my computer?': 'desk',
    'Show me a map': 'map',
    'What do you do when I’m not here?': 'away',
    'Can you search the web?': 'web',
    'Can you read files?': 'files',
    'Does it work with Notion?': 'connect',
    'Show me something you made': 'made',
    'What is this?': 'what',
    'What is the capital of France?': 'lost',
  };

  expect(
    Object.fromEntries(
      Object.keys(cases).map((question) => [question, topicOf(question)])
    )
  ).toEqual(cases);
});

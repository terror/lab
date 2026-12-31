import { z } from 'zod';

import { positiveId, validator } from '../http/validator';

export const chatParam = validator(
  'param',
  z.object({
    id: positiveId.describe(
      'Number of the chat, from `lab chats` or `lab chats shared`'
    ),
  })
);

export const chatTakes = { id: 'chat' };

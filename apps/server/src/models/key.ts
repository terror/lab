import type { modelKeySchema } from '@lab/protocol/schemas';
import { z } from 'zod';

export function modelName({ id, provider }: z.infer<typeof modelKeySchema>) {
  return `${provider}/${id}`;
}

export const modelText = z
  .string()
  .regex(/^[^/]+\/./, 'Name a model the way `lab models` does')
  .describe('Its provider and id, such as openai/gpt-5.5, from `lab models`')
  .transform((name) => {
    const [provider = '', ...id] = name.split('/');

    return { id: id.join('/'), provider };
  });

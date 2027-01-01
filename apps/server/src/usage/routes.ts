import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { commands } from '../http/command';
import { table } from '../http/table';
import { validator } from '../http/validator';
import { flushUsage } from './events';
import { readBudget, setBudget, usageReport } from './service';
import { dollars, spendSchema } from './spend';

const range = validator(
  'query',
  z.object({
    days: z.coerce
      .number()
      .int()
      .min(1)
      .max(365)
      .default(30)
      .describe('How many days to look back'),
  })
);

const budgetBody = validator(
  'json',
  z.object({
    limit: spendSchema.nullable().describe('Dollars you can spend a month'),
  })
);

const counted = z.object({
  cost: z.number(),
  input: z.number(),
  output: z.number(),
  responses: z.number(),
});

function cells(name: string, row: z.infer<typeof counted>) {
  return [
    name,
    row.responses.toLocaleString('en-US'),
    row.input.toLocaleString('en-US'),
    row.output.toLocaleString('en-US'),
    dollars(row.cost),
  ];
}

const report = commands(
  'See what your chats used',
  z.object({
    conversations: z.array(
      z.object({
        cost: z.number(),
        id: z.number(),
        title: z.string().nullable(),
      })
    ),
    daily: z.array(
      z.object({ cost: z.number(), date: z.string(), tokens: z.number() })
    ),
    models: z.array(
      counted.extend({
        maker: z.string(),
        model: z.string(),
        name: z.string(),
        provider: z.string(),
      })
    ),
    summary: counted.optional(),
  }),
  {
    about: 'See what your chats used lately',
    name: 'usage_list',
    options: { days: 30 },
    show: ({ models, summary }) =>
      table(
        ['Model', 'Answers', 'Tokens in', 'Tokens out', 'Cost'],
        [
          ...models.map((model) => cells(model.name, model)),
          ...(summary && models.length > 0 ? [cells('Total', summary)] : []),
        ],
        'Nothing used yet'
      ),
  }
);

const budget = z.object({
  cap: z.number().nullable(),
  limit: z.number().nullable(),
  spent: z.number(),
});

function spending({ cap, limit, spent }: z.infer<typeof budget>) {
  return [
    `You spent ${dollars(spent)} this month.`,
    limit === null
      ? 'You have no budget.'
      : `Your budget is ${dollars(limit)}.`,
    cap !== null && `The admin lets you spend ${dollars(cap)}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

const budgetReading = commands('See your monthly budget', budget, {
  about: 'See what you spent this month, and your budget',
  name: 'usage_budget',
  show: spending,
});

const budgetChange = commands(
  'Set your monthly budget',
  budget,
  {
    about: 'Remove your monthly budget',
    name: 'usage_remove_budget',
    set: { limit: null },
    show: spending,
  },
  {
    about: 'Set how many dollars you want to spend a month',
    name: 'usage_set_budget',
    show: spending,
    takes: { limit: 'amount' },
  }
);

const usage = new Hono()
  .use(requireUser)
  .get('/budget', budgetReading, async (c) => {
    await flushUsage();

    return c.json(await readBudget(c.get('user').id));
  })
  .put('/budget', budgetChange, budgetBody, async (c) => {
    const { id } = c.get('user');

    const { limit } = c.req.valid('json');

    await setBudget(id, limit);

    return c.json(await readBudget(id));
  })
  .get('/', report, range, async (c) => {
    const { days } = c.req.valid('query');

    return c.json(await usageReport(c.get('user').id, days));
  });

export default usage;

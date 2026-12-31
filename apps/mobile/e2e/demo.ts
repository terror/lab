const plan = `Here’s a relaxed three days in Lisbon, with most of the walking in the morning.

## Day 1: Alfama and the river

- **Morning:** Miradouro da Senhora do Monte before the crowds [visitlisboa.com](https://www.visitlisboa.com/en/places/miradouro)
- **Lunch:** grilled sardines near the *Feira da Ladra*
- **Evening:** a short fado set, booked ahead

## Day 2: Belém

1. Take tram **15E** from Praça da Figueira.
2. See the monastery first. Tickets are timed.
3. Eat the pastries warm.

| Place | Opens | Price |
| --- | --- | --- |
| Jerónimos Monastery | 9:30 | €18 |
| Belém Tower | 9:30 | €15 |
| MAAT | 10:00 | €11 |

> The monastery closes on Mondays.

Want me to add places to eat near each stop?`;

const code = `The total was adding strings. Turn each price into a number first:

\`\`\`ts
export function total(prices: string[]) {
  return prices.reduce((sum, price) => sum + Number(price), 0);
}
\`\`\`

\`Number('')\` is \`0\`, so an empty field no longer breaks it.`;

const packing = `Late October is mild, around 15 to 22 °C, with some rain.

- A light waterproof jacket
- Shoes with grip, because the pavements are smooth and steep
- One warm layer for the evenings

I’d leave the umbrella at home. The wind by the river turns them inside out.`;

const replies = [code, plan, packing, plan, packing, plan];

type Server = {
  api: (
    method: string,
    path: string,
    body?: unknown
  ) => Promise<{ id: number; running: boolean }>;
};

async function ask({ api }: Server, content: string, id?: number) {
  const body = {
    attachments: [],
    content,
    requestId: crypto.randomUUID(),
  };

  const chat = id ?? (await api('POST', '/conversations', body)).id;

  if (id !== undefined) {
    await api('POST', `/conversations/${id}/messages`, body);
  }

  do {
    await Bun.sleep(500);
  } while ((await api('GET', `/conversations/${chat}`)).running);

  return chat;
}

export default {
  replies,
  setup: async (server: Server) => {
    const fix = await ask(server, 'Why does total() return “012”?');

    await server.api('PATCH', `/conversations/${fix}`, {
      title: 'Fix the price total',
    });

    const trip = await ask(server, 'Plan three easy days in Lisbon');

    await ask(server, 'What should I pack?', trip);

    await server.api('PATCH', `/conversations/${trip}`, {
      title: 'Three days in Lisbon',
    });
  },
  speed: 45,
  title: 'New idea',
};

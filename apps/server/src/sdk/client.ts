import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export type Account = {
  /** What `lab sign-in` saved, which lets anyone who has it be you. */
  cookie: string;
  /** The address you open Lab at, such as `https://lab.example.com`. */
  origin: string;
};

export type Answer = { chat: number; text: string };

export type AskOptions = {
  /**
   * Number of a chat to carry on in, instead of starting a new one. In one you
   * share, Lab only answers when you mention `@Lab`.
   */
  chat?: number;
  /** A model from `lab.models.list()`. */
  model?: string;
  /** Called with each new piece of the answer while Lab writes it. */
  onText?: (text: string) => void;
};

export type Message = { from: string; text: string };

export type Model = {
  context: number;
  default: boolean;
  model: string;
  name: string;
};

export class LabError extends Error {
  /** The chat it happened in, when Lab stopped while answering. */
  readonly chat: number | undefined;
  /** The HTTP status, when Lab refused a request. */
  readonly status: number | undefined;

  constructor(
    message: string,
    {
      cause,
      chat,
      status,
    }: { cause?: unknown; chat?: number; status?: number } = {}
  ) {
    super(message, { cause });

    this.chat = chat;
    this.name = 'LabError';
    this.status = status;
  }
}

/** Read the account that `lab sign-in` saved on this computer. */
export function savedAccount(): Account {
  const folder = process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config');

  try {
    return JSON.parse(
      readFileSync(join(folder, 'lab/account.json'), 'utf8')
    ) as Account;
  } catch (cause) {
    throw new Error('Run `lab sign-in` with the address of your Lab first', {
      cause,
    });
  }
}

type Values = Record<string, number | string>;

type Given = { body?: object; path?: Values; query?: Values };

type AnswerEvent =
  | { kind: 'asking' }
  | { kind: 'done' }
  | { kind: 'failed'; message: string }
  | { kind: 'text'; text: string };

type Entry = {
  data?: { author?: { name?: string }; text?: string };
  id: number;
  kind: string;
  model?: {
    content: string | { text?: string; type: string }[];
    role: string;
  }[];
};

type EntryPage = { items: Entry[]; next: unknown };

type Catalog = {
  default: { id: string; provider: string } | null;
  models: {
    contextWindow: number;
    id: string;
    name: string;
    provider: string;
  }[];
};

function part(value: number | string) {
  const text = String(value);

  // An address drops these, so they would lead to something else.
  if (/^\.{0,2}$/.test(text)) {
    throw new LabError(`“${text}” isn’t the name of anything in Lab`);
  }

  return encodeURIComponent(text);
}

function messageOf({ data, kind, model = [] }: Entry): Message[] {
  if (kind === 'lab.message') {
    return [{ from: data?.author?.name ?? 'You', text: data?.text ?? '' }];
  }

  const text = model
    .filter(({ role }) => role === 'assistant')
    .flatMap(({ content }) =>
      typeof content === 'string'
        ? [content]
        : content.map((piece) =>
            piece.type === 'text' ? (piece.text ?? '') : ''
          )
    )
    .join('')
    .trim();

  return text ? [{ from: 'Lab', text }] : [];
}

async function* piecesOf(
  request: Promise<Response>
): AsyncGenerator<Uint8Array> {
  try {
    yield* (await request).body ?? [];
  } catch (error) {
    // `ask` says that the connection was lost when no ending has come.
    if (error instanceof LabError && error.status !== undefined) {
      throw error;
    }
  }
}

async function* eventsIn(request: Promise<Response>) {
  const decoder = new TextDecoder();

  let waiting = '';

  for await (const chunk of piecesOf(request)) {
    waiting += decoder.decode(chunk, { stream: true });

    const events = waiting.split('\n\n');

    waiting = events.pop() ?? '';

    for (const event of events) {
      const lines = event.split('\n');

      if (lines.includes('event: answer')) {
        yield JSON.parse(
          lines
            .filter((line) => line.startsWith('data: '))
            .map((line) => line.slice('data: '.length))
            .join('\n')
        ) as AnswerEvent;
      }
    }
  }
}

export class Client {
  readonly #account: Account;

  constructor({ cookie, origin }: Account) {
    const { hostname, protocol } = new URL(origin);

    const local = ['127.0.0.1', '[::1]', 'localhost'].includes(hostname);

    if (protocol !== 'https:' && !(local && protocol === 'http:')) {
      throw new LabError('The address of Lab has to start with https://');
    }

    // Without this, the error of a request would show the cookie.
    if (!/^[!-~]+=[ -~]+$/.test(cookie)) {
      throw new LabError('That isn’t a cookie of Lab');
    }

    this.#account = { cookie, origin };
  }

  async ask(
    content: string,
    { chat, model, onText }: AskOptions = {}
  ): Promise<Answer> {
    const draft = { attachments: [], content };

    const { after, id } =
      chat === undefined
        ? await this.#start(draft, model)
        : await this.#carryOn(chat, draft, model);

    const answer = this.#send('GET', `conversations/${id}/answer`, {
      query: { after },
    });

    let text = '';

    for await (const event of eventsIn(answer)) {
      switch (event.kind) {
        case 'asking': {
          throw new LabError(
            'Lab has a question first. See it with lab.chats.question()',
            { chat: id }
          );
        }
        case 'done': {
          return { chat: id, text };
        }
        case 'failed': {
          throw new LabError(event.message, { chat: id });
        }
        case 'text': {
          text += event.text;
          onText?.(event.text);
        }
      }
    }

    throw new LabError('Lost the connection while Lab was answering', {
      chat: id,
    });
  }

  async models(): Promise<{ models: Model[] }> {
    const { default: usual, models } = await this.run<Catalog>('GET', 'models');

    return {
      models: models.map(({ contextWindow, id, name, provider }) => ({
        context: contextWindow,
        default: usual?.id === id && usual.provider === provider,
        model: `${provider}/${id}`,
        name,
      })),
    };
  }

  async read(chat: number): Promise<{ messages: Message[] }> {
    const messages: Message[] = [];

    let first: number | undefined = 1;

    while (first !== undefined) {
      const page: EntryPage = await this.run(
        'GET',
        `conversations/${chat}/entries`,
        { query: { limit: 100, minEntryId: first, order: 'ascending' } }
      );

      messages.push(...page.items.flatMap(messageOf));

      const last = page.items.at(-1);

      first = page.next && last ? last.id + 1 : undefined;
    }

    return { messages };
  }

  async run<Result>(
    method: string,
    path: string,
    given: Given = {}
  ): Promise<Result> {
    const text = await (await this.#send(method, path, given)).text();

    return (text ? JSON.parse(text) : undefined) as Result;
  }

  async #carryOn(chat: number, draft: object, model: string | undefined) {
    const { chats } = await this.run<{ chats: { id: number }[] }>(
      'GET',
      'conversations/active'
    );

    // Its answer would otherwise come back as the answer to this question.
    if (chats.some(({ id }) => id === chat)) {
      throw new LabError('Lab is still answering in this chat', { chat });
    }

    const { items } = await this.run<EntryPage>(
      'GET',
      `conversations/${chat}/entries`,
      { query: { limit: 1, order: 'descending' } }
    );

    if (model !== undefined) {
      await this.run('PATCH', `conversations/${chat}/model`, {
        body: { model },
      });
    }

    await this.run('POST', `conversations/${chat}/messages`, { body: draft });

    return { after: items[0]?.id ?? 0, id: chat };
  }

  async #send(
    method: string,
    path: string,
    { body, path: named = {}, query = {} }: Given
  ) {
    const filled = Object.entries(named).reduce(
      (address, [name, value]) => address.replace(`{${name}}`, part(value)),
      path
    );

    const url = new URL(`/api/${filled}`, this.#account.origin);

    for (const [name, value] of Object.entries(query)) {
      url.searchParams.set(name, String(value));
    }

    const response = await fetch(url, {
      body: body && JSON.stringify(body),
      headers: {
        cookie: this.#account.cookie,
        ...(body && { 'content-type': 'application/json' }),
      },
      method,
      redirect: 'error',
    }).catch((cause: unknown) => {
      throw new LabError('Couldn’t reach Lab', { cause });
    });

    if (!response.ok) {
      const { error } = (await response.json().catch(() => ({}))) as {
        error?: string;
      };

      throw new LabError(
        response.status === 401
          ? 'Your sign-in has ended. Run `lab sign-in` again'
          : (error ?? `Lab answered with ${response.status}`),
        { status: response.status }
      );
    }

    return response;
  }

  async #start(draft: object, model: string | undefined) {
    const { id } = await this.run<{ id: number }>('POST', 'conversations', {
      body: { ...draft, ...(model !== undefined && { model: keyOf(model) }) },
    });

    return { after: 0, id };
  }
}

function keyOf(model: string) {
  const [provider = '', ...id] = model.split('/');

  return { id: id.join('/'), provider };
}

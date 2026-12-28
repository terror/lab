import type { Context } from '@earendil-works/chord/context';
import { contentText } from '@earendil-works/pi-ai';
import type {
  ConversationId,
  EntryRecord,
  ToolExecutionApi,
} from '@earendil-works/pi-durable';
import { conversationDoc, pages } from '@lab/harness';
import { APPROVED, type ToolName, readApproval } from '@lab/protocol/details';

import { latestMessage, messageData } from '../chats/message-entry';
import { harness } from '../core/harness';
import { readOutside } from '../memory/outside';

const PAGE = 100;

const REMEMBERED = 500;

const BEFORE = /(?:^|[^\w.-])(?:www\.)?$/i;

const AFTER = /^\/?[!'*,.:;?_~]*(?:$|[\s"#()<>[\\\]^`{|}]|[^\x21-\x7e])/;

const sources: ReadonlySet<string> = new Set<ToolName>([
  'place_search',
  'web_fetch',
  'web_search',
]);

const FoundDoc = conversationDoc<{ urls: string[] }>('lab.found', () => ({
  urls: [],
}));

function inScript({ callId }: Pick<ToolExecutionApi, 'callId'>) {
  return callId.includes('/');
}

export async function rememberFound(
  api: ToolExecutionApi,
  urls: readonly string[],
  context: Context
) {
  if (!inScript(api)) {
    return;
  }

  await api.commit(async (tx) => {
    const doc = await tx.doc(FoundDoc, api.conversationId);

    doc.urls = [...new Set([...doc.urls, ...urls])].slice(-REMEMBERED);
  }, context);
}

function bare(url: string) {
  return url
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/#.*$/s, '')
    .replace(/\/$/, '');
}

function spellings(url: string) {
  const address = URL.canParse(url) ? new URL(url).href : url;

  return [...new Set([bare(url), bare(address)])].filter(Boolean);
}

function mentions(text: string, address: string) {
  const content = address.includes('/') ? text : text.toLowerCase();

  for (
    let index = content.indexOf(address);
    index !== -1;
    index = content.indexOf(address, index + 1)
  ) {
    const end = index + address.length;

    if (
      BEFORE.test(content.slice(Math.max(0, index - 5), index)) &&
      AFTER.test(content.slice(end, end + 10))
    ) {
      return true;
    }
  }

  return false;
}

export function hasAddress(contents: readonly string[], url: string) {
  const addresses = spellings(url);

  return contents.some((text) =>
    addresses.some((address) => mentions(text, address))
  );
}

function texts(entry: EntryRecord) {
  const message = messageData(entry);

  const results = (entry.model ?? []).flatMap((item) => {
    if (item.role !== 'toolResult' || !sources.has(item.toolName)) {
      return [];
    }

    const approval = readApproval(item.details);

    return [
      item.isError ? '' : contentText(item.content, '\n'),
      ...(approval?.decision === APPROVED ? approval.summary : []),
    ];
  });

  return [
    message?.text ?? '',
    ...(message?.files ?? []).map(({ text }) => text ?? ''),
    ...results,
  ];
}

async function hasSeen(id: ConversationId, url: string, context: Context) {
  const found = await harness().snapshot(FoundDoc, id, context);

  if (hasAddress(found?.urls ?? [], url)) {
    return true;
  }

  for await (const items of pages((cursor) =>
    harness().commit(
      (tx) => tx.scanEntries({ conversationId: id }, PAGE, cursor),
      context
    )
  )) {
    if (hasAddress(items.flatMap(texts), url)) {
      return true;
    }
  }

  return false;
}

async function starters(
  id: ConversationId,
  context: Context
): Promise<ConversationId[]> {
  const record = await harness().commit((tx) => tx.conversation(id), context);

  const parent = record?.owner?.conversationId;

  return parent === undefined
    ? [id]
    : [id, ...(await starters(parent, context))];
}

async function some(
  ids: readonly ConversationId[],
  check: (id: ConversationId) => Promise<boolean>
) {
  const answers = await Promise.all(ids.map(check));

  return answers.includes(true);
}

async function scheduled(id: ConversationId, context: Context) {
  const conversation = await harness().conversation(id, context);

  const message = conversation && (await latestMessage(conversation));

  return message !== undefined && messageData(message)?.scheduled !== undefined;
}

export async function permission(
  api: ToolExecutionApi,
  url: string,
  context: Context
): Promise<'ask' | 'open' | 'refuse'> {
  const ids = await starters(api.conversationId, context);

  if (
    !(await some(ids, (id) => readOutside(id, context))) ||
    (await some(ids, (id) => hasSeen(id, url, context)))
  ) {
    return 'open';
  }

  return inScript(api) ||
    ids.length > 1 ||
    (await scheduled(api.conversationId, context))
    ? 'refuse'
    : 'ask';
}

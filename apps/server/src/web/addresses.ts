import type { Context } from '@earendil-works/chord/context';
import { contentText } from '@earendil-works/pi-ai';
import type {
  ConversationId,
  EntryRecord,
  ToolExecutionApi,
} from '@earendil-works/pi-durable';
import { conversationDoc, pages } from '@lab/harness';
import type { ToolName } from '@lab/protocol/details';

import { harness } from '../core/harness';
import { inScript, starters } from '../transcript/attended';
import { messageData } from '../transcript/message-entry';
import { readOutside } from '../transcript/outside';

const PAGE = 100;

const REMEMBERED = 500;

const BEFORE = /(?<![\w.-])(?:www\.)?/;

const AFTER = /(?=\/?[!'*,.:;?_~]*(?:$|[\s"#()<>[\\\]^`{|}]|[^\x21-\x7e]))/;

const HOST = /^([^#/?]*@)?([^#/?]*)/;

const sources: ReadonlySet<string> = new Set<ToolName>([
  'place_search',
  'web_fetch',
  'web_search',
]);

const FoundDoc = conversationDoc<{ urls: string[] }>('lab.found', () => ({
  urls: [],
}));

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

export function domain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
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

function mentionOf(address: string) {
  const [start, user = '', host = ''] = HOST.exec(address) ?? [''];

  const rest = address.slice(start.length);

  return new RegExp(
    `(?i:${BEFORE.source})${RegExp.escape(user)}(?i:${RegExp.escape(host)})${RegExp.escape(rest)}${AFTER.source}`
  );
}

export function hasAddress(contents: readonly string[], url: string) {
  const mentions = spellings(url).map(mentionOf);

  return contents.some((text) =>
    mentions.some((mention) => mention.test(text))
  );
}

function texts(entry: EntryRecord) {
  const message = messageData(entry);

  const results = (entry.model ?? []).flatMap((item) =>
    item.role === 'toolResult' && !item.isError && sources.has(item.toolName)
      ? [contentText(item.content, '\n')]
      : []
  );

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

async function some(
  ids: readonly ConversationId[],
  check: (id: ConversationId) => Promise<boolean>
) {
  const answers = await Promise.all(ids.map(check));

  return answers.includes(true);
}

export async function mayOpen(
  api: ToolExecutionApi,
  url: string,
  context: Context
) {
  const ids = await starters(api.conversationId, context);

  return (
    !(await some(ids, (id) => readOutside(id, context))) ||
    (await some(ids, (id) => hasSeen(id, url, context)))
  );
}

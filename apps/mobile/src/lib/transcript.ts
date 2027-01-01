import {
  CompactionEntry,
  type EntryRecord,
  type InboxState,
  type LiveState,
  type TranscriptItem,
} from '@earendil-works/pi-durable';
import { runEndingTitles } from '@lab/protocol/alerts';
import { approvalsOf } from '@lab/protocol/approvals';
import { assertNever } from '@lab/protocol/assert';
import { DENIED, readDetails } from '@lab/protocol/details';
import { failureEnding } from '@lab/protocol/failure';
import { type Sender, parseMessage, senderOf } from '@lab/protocol/messages';
import {
  CONTINUE_PROMPT,
  MESSAGE_KIND,
  quietEnding,
} from '@lab/protocol/schemas';
import { asksQuestion } from '@lab/protocol/tools';
import type { Gap } from '@lab/sdk/chat';

export type MessageImage =
  | { data: string; mimeType: string }
  | { entryId: number; index: number };

export type Row =
  | {
      done: boolean;
      key: string;
      kind: 'answer';
      streaming: boolean;
      text: string;
    }
  | { key: string; kind: 'earlier' }
  | { key: string; kind: 'failure'; retry: boolean; text: string }
  | { gap: Gap; key: string; kind: 'gap' }
  | { key: string; kind: 'notice'; text: string }
  | {
      files: { name: string; uploadId?: string }[];
      images: MessageImage[];
      key: string;
      kind: 'message';
      queued: boolean;
      sender: Sender;
      text: string;
    }
  | { answer: string; key: string; kind: 'receipt'; prompt: string }
  | { count: number; key: string; kind: 'steps' };

type Content =
  | string
  | readonly {
      data?: string;
      mimeType?: string;
      name?: string;
      text?: string;
      type: string;
    }[]
  | undefined;

type Result = { details?: unknown; toolCallId: string; toolName: string };

const messageKinds = new Set([MESSAGE_KIND, 'pi.user']);

function contentText(content: Content) {
  if (typeof content === 'string') {
    return content;
  }

  return (content ?? [])
    .map((part) => (part.type === 'text' ? (part.text ?? '') : ''))
    .join('');
}

function messageImages(content: Content, entryId?: number): MessageImage[] {
  if (typeof content === 'string') {
    return [];
  }

  return (content ?? [])
    .filter(({ type }) => type === 'image')
    .flatMap(({ data, mimeType }, index): MessageImage[] => {
      if (data && mimeType) {
        return [{ data, mimeType }];
      }

      return entryId === undefined ? [] : [{ entryId, index }];
    });
}

function messageRow(
  data: unknown,
  content: Content,
  place: { key: string; queued: boolean },
  entryId?: number
): Row[] {
  const message = parseMessage(data);

  const files = (message?.files ?? [])
    .filter(({ type }) => type === 'file')
    .map(({ name, uploadId }) => ({ name, uploadId }));

  const images = messageImages(content, entryId);

  const text = message?.text ?? contentText(content);

  if (!text && files.length === 0 && images.length === 0) {
    return [];
  }

  return [
    {
      ...place,
      files,
      images,
      kind: 'message',
      sender: senderOf(message ?? {}),
      text,
    },
  ];
}

function receipts({ details, toolCallId, toolName }: Result) {
  if (toolName === 'ask_user') {
    const asked = readDetails(toolName, details);

    return asked?.answer === undefined
      ? []
      : [{ answer: asked.answer, prompt: asked.question }];
  }

  if (toolName === 'location_ask') {
    const asked = readDetails(toolName, details);

    const answer = asked?.place?.address ?? asked?.answer;

    return answer === undefined
      ? []
      : [
          {
            answer: answer === DENIED ? 'Not shared' : answer,
            prompt: 'Location',
          },
        ];
  }

  return approvalsOf({ callId: toolCallId, name: toolName }, details).flatMap(
    ({ action, decision }) =>
      decision === undefined
        ? []
        : [
            {
              answer: decision === DENIED ? 'Denied' : 'Approved',
              prompt: action,
            },
          ]
  );
}

class Rows {
  #last = 0;
  readonly rows: Row[] = [];

  constructor(from?: Rows) {
    if (from) {
      this.#last = from.#last;
      this.rows = [...from.rows];
    }
  }

  answer(parts: Exclude<Content, string>, streaming: boolean) {
    const last = parts?.at(-1);

    for (const [index, part] of (parts ?? []).entries()) {
      const key = `after-${this.#last}-${index}`;

      if (part.type === 'text' && part.text?.trim()) {
        this.rows.push({
          done: false,
          key,
          kind: 'answer',
          streaming: streaming && part === last,
          text: part.text,
        });
      } else if (part.type === 'toolCall' && !asksQuestion(part.name ?? '')) {
        this.#step(key);
      }
    }
  }

  entry(entry: EntryRecord) {
    const key = `entry-${entry.id}`;
    const message = entry.model?.[0];

    if (message?.role === 'assistant') {
      this.answer(message.content, false);
    } else if (message?.role === 'toolResult') {
      this.rows.push(
        ...receipts(message).map((receipt, index) => ({
          ...receipt,
          key: `${key}-${index}`,
          kind: 'receipt' as const,
        }))
      );
    } else if (entry.kind === CompactionEntry.kind) {
      this.finish();
      this.rows.push({
        key,
        kind: 'notice',
        text: 'Earlier messages were summarized',
      });
    } else if (
      messageKinds.has(entry.kind) &&
      message?.content !== CONTINUE_PROMPT
    ) {
      this.finish();

      this.rows.push(
        ...messageRow(
          entry.data,
          message?.content,
          { key, queued: false },
          entry.id
        )
      );
    }

    this.#last = entry.id;
  }

  finish() {
    const last = this.rows.at(-1);

    if (last?.kind === 'answer') {
      this.rows[this.rows.length - 1] = { ...last, done: true };
    }
  }

  #step(key: string) {
    const last = this.rows.at(-1);

    if (last?.kind === 'steps') {
      this.rows[this.rows.length - 1] = { ...last, count: last.count + 1 };
    } else {
      this.rows.push({ count: 1, key, kind: 'steps' });
    }
  }
}

export function savedRows(items: readonly TranscriptItem[]) {
  const saved = new Rows();

  for (const item of items) {
    switch (item.kind) {
      case 'earlier':
        saved.rows.push({ key: 'earlier', kind: 'earlier' });
        break;
      case 'entry':
        saved.entry(item.entry);
        break;
      case 'gap':
        saved.rows.push({ gap: item, key: `gap-${item.after}`, kind: 'gap' });
        break;
      default:
        assertNever(item);
    }
  }

  return saved;
}

export function liveRows(
  saved: Rows,
  live: LiveState | undefined,
  inbox: InboxState | undefined,
  items: readonly TranscriptItem[]
): Row[] {
  const all = new Rows(saved);

  all.answer(live?.generation?.message?.content, true);

  if (!live?.run) {
    all.finish();
  }

  const quiet = live?.run ? undefined : quietEnding(items);

  const ending = live?.runFailure ? failureEnding(live.runFailure) : quiet;

  if (ending) {
    all.rows.push({
      key: 'failure',
      kind: 'failure',
      retry: ending !== 'aborted' && ending !== 'nothing_to_answer',
      text: runEndingTitles[ending],
    });
  }

  for (const item of inbox?.items ?? []) {
    const place = { key: `queued-${item.id}`, queued: true };

    if (item.mode !== 'write') {
      all.rows.push(...messageRow(item.entry?.data, item.content, place));
    } else if (item.entry.kind === MESSAGE_KIND) {
      all.rows.push(...messageRow(item.entry.data, undefined, place));
    }
  }

  return all.rows;
}

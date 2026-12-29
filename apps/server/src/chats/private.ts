import {
  type EntryRecord,
  type JsonObject,
  UserEntry,
} from '@earendil-works/pi-durable';
import { assertNever } from '@lab/protocol/assert';
import { type ToolName, readDetails } from '@lab/protocol/details';

import { isMessage } from './message-entry';

type Message = NonNullable<EntryRecord['model']>[number];

type Reply = Extract<Message, { role: 'assistant' }>;

type Result = Extract<Message, { role: 'toolResult' }>;

const shownTools: ReadonlySet<string> = new Set<ToolName>([
  'artifact_create',
  'artifact_update',
  'ask_user',
  'directions',
  'image_generate',
  'map_show',
  'sandbox_save',
]);

function isShownPart(part: Reply['content'][number]) {
  switch (part.type) {
    case 'text':
      return true;
    case 'thinking':
      return false;
    case 'toolCall':
      return shownTools.has(part.name);
    default:
      return assertNever(part);
  }
}

function locates({ details }: Result) {
  return (
    readDetails('map_show', details)?.places.some(({ here }) => here) === true
  );
}

function isShownResult(message: Result) {
  return (
    shownTools.has(message.toolName) && !message.isError && !locates(message)
  );
}

function withoutDistances(message: Result): Result {
  const details = readDetails('map_show', message.details);

  if (!details) {
    return message;
  }

  const places = details.places.map((place) =>
    Object.fromEntries(
      Object.entries(place).filter(([key]) => key !== 'distance')
    )
  );

  return { ...message, details: { ...details, places } };
}

export function isPrivate(entry: EntryRecord, hiddenBefore: Date | undefined) {
  const message = entry.model?.[0];

  return (
    hiddenBefore !== undefined &&
    message !== undefined &&
    message.timestamp < hiddenBefore.getTime()
  );
}

function shownMessage(entry: EntryRecord, message: Message): Message {
  const { role, timestamp } = message;

  switch (role) {
    case 'assistant':
      return { ...message, content: message.content.filter(isShownPart) };
    case 'system':
      return { content: '', role, timestamp };
    case 'toolResult': {
      const { isError, toolCallId, toolName } = message;

      return isShownResult(message)
        ? withoutDistances(message)
        : { content: [], isError, role, timestamp, toolCallId, toolName };
    }
    case 'user':
      return isMessage(entry) || entry.kind === UserEntry.kind
        ? message
        : { content: '', role, timestamp };
    default:
      return assertNever(message);
  }
}

export function withoutPrivate(
  entry: EntryRecord,
  hiddenBefore: Date | undefined
): EntryRecord {
  const message = entry.model?.[0];

  if (!message || !isPrivate(entry, hiddenBefore)) {
    return entry;
  }

  const { conversationId, data, id, kind } = entry;

  const shown = shownMessage(entry, message);

  const kept: JsonObject | typeof data =
    message.role === 'toolResult' && shown !== message
      ? { diagnostics: [] }
      : data;

  return {
    conversationId,
    id,
    kind,
    model: [shown],
    ...(kept !== undefined && { data: kept }),
  };
}

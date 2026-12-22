import type {
  ConversationId,
  EntryId,
  SubmissionId,
} from '@earendil-works/pi-durable';

export function toConversationId(id: number) {
  return id as ConversationId;
}

export function toEntryId(id: number) {
  return id as EntryId;
}

export function toSubmissionId(id: number) {
  return id as SubmissionId;
}

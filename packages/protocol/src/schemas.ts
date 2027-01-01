import type { Message } from '@earendil-works/pi-ai';
import { MODEL_THINKING_LEVELS } from '@earendil-works/pi-ai/providers/model-schema';
import type {
  ConversationView,
  DocumentContent,
  RunFailureReason,
  TranscriptItem,
} from '@earendil-works/pi-durable';
import { z } from 'zod';

import { assertNever } from './assert';
import type { ToolName } from './details';
import type { ModelFailure } from './failure';
import { ATTACHMENT_NAME_LENGTH } from './lengths';
import type { MacRequest } from './mac';
import { PLAN_LIMIT, PLAN_STATUSES, type Plan, STEP_LENGTH } from './plan';
import {
  CHAT_SORTS,
  FOLLOW_UPS,
  FONT_NAME,
  FONT_SIZE,
  type Flag,
  type Preferences,
  type ShortcutCommand,
  THEMES,
  WELCOMES,
} from './preferences';

export type AppEvents = {
  ready: '';
  saved: { artifactId: string; key: string };
};

export type ChatEvents = {
  ops: Extract<DocumentContent, { kind: 'delta' }>['ops'];
  plan: Plan;
  status: string;
  value: ConversationView;
};

export type MacEvents = { ready: ''; request: MacRequest };

export const imageTypes = [
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type ImageType = (typeof imageTypes)[number];

export const documentTypes = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;

export const MESSAGE_KIND = 'lab.message';

export const CONTINUE_PROMPT =
  'Your last turn ended without an answer or a tool call. Carry on from where you left off, or if the work is done, answer now.';

export const UNCHANGED_TOOL = 'schedule_unchanged' satisfies ToolName;

export type RunEnding =
  | ModelFailure
  | RunFailureReason
  | 'length_limit'
  | 'spend_limit';

export function messageEnding(
  message: Message | undefined
): RunEnding | undefined {
  if (!message) {
    return undefined;
  }

  switch (message.role) {
    case 'assistant':
      return message.stopReason === 'length' ? 'length_limit' : undefined;
    case 'system':
    case 'user':
      return undefined;
    case 'toolResult':
      return message.toolName === UNCHANGED_TOOL ? undefined : 'spend_limit';
    default:
      return assertNever(message);
  }
}

export function quietEnding(items: readonly TranscriptItem[]) {
  const last = items.at(-1);

  return messageEnding(
    last?.kind === 'entry' ? last.entry.model?.at(-1) : undefined
  );
}

export const MAX_ATTACHMENT_TEXT = 4_000_000;

export const MAX_IMAGE_DATA = 8_000_000;

const CHARS_PER_TOKEN = 4;

const CONTEXT_SHARE = 0.5;

const DEFAULT_CONTEXT_WINDOW = 100_000;

const INSTRUCTION_TOKENS = 20_000;

export const ANSWER_TOKENS = 8_192;

export function attachmentTextLimit(contextWindow = DEFAULT_CONTEXT_WINDOW) {
  const tokens = Math.min(
    contextWindow * CONTEXT_SHARE,
    contextWindow - INSTRUCTION_TOKENS - ANSWER_TOKENS
  );

  return Math.max(
    0,
    Math.min(MAX_ATTACHMENT_TEXT, Math.floor(tokens * CHARS_PER_TOKEN))
  );
}

const pointerFields = {
  name: z.string().trim().min(1).max(ATTACHMENT_NAME_LENGTH),
  type: z.literal('pointer'),
};

export const pointerSchema = z.discriminatedUnion('kind', [
  z.object({
    ...pointerFields,
    chat: z.number().int().positive(),
    id: z.string().min(1).max(200),
    kind: z.literal('app'),
  }),
  z.object({
    ...pointerFields,
    id: z.number().int().positive(),
    kind: z.enum(['chat', 'connector', 'project']),
  }),
]);

export type Pointer = z.infer<typeof pointerSchema>;

export const attachmentSchema = z.discriminatedUnion('type', [
  pointerSchema,
  z.object({
    data: z.base64().max(MAX_IMAGE_DATA),
    mimeType: z.enum(imageTypes),
    libraryId: z.number().int().positive().optional(),
    name: z.string().max(ATTACHMENT_NAME_LENGTH),
    type: z.literal('image'),
  }),
  z.object({
    libraryId: z.number().int().positive().optional(),
    name: z.string().max(ATTACHMENT_NAME_LENGTH),
    text: z.string().max(MAX_ATTACHMENT_TEXT),
    type: z.literal('file'),
    uploadId: z.uuid().optional(),
  }),
]);

export type Attachment = z.infer<typeof attachmentSchema>;

export type AttachedFile = Exclude<Attachment, Pointer>;

export function splitAttachments(attachments: readonly Attachment[]) {
  return {
    files: attachments.filter(
      (attachment): attachment is AttachedFile => attachment.type !== 'pointer'
    ),
    pointers: attachments.filter(
      (attachment): attachment is Pointer => attachment.type === 'pointer'
    ),
  };
}

export const sortSchema = z.enum(CHAT_SORTS);

export const HINT_LIMIT = 100;

export const shortcutSchema = z
  .string()
  .regex(
    /^CmdOrCtrl\+(Alt\+)?(Shift\+)?(Key[A-Z]|Digit[0-9]|Backslash|BracketLeft|BracketRight|Comma|Equal|Minus|Period|Quote|Semicolon|Slash)$/
  );

const shortcutsSchema = z
  .object({
    'new-chat': shortcutSchema,
    search: shortcutSchema,
    settings: shortcutSchema,
  } satisfies Record<ShortcutCommand, z.ZodType<string>>)
  .partial();

const flagsSchema = z
  .object({ words: z.boolean() } satisfies Record<Flag, z.ZodType<boolean>>)
  .partial();

export const fontSchema = z.string().trim().regex(FONT_NAME);

export const preferencesSchema = z.object({
  chatSort: sortSchema,
  codeFont: fontSchema,
  developerMode: z.boolean(),
  flags: flagsSchema,
  followUp: z.enum(FOLLOW_UPS),
  font: fontSchema,
  fontSize: z.number().int().min(FONT_SIZE.min).max(FONT_SIZE.max),
  hints: z.array(z.string().min(1).max(64)).max(HINT_LIMIT),
  lineNumbers: z.boolean(),
  scene: z.string().regex(/^[a-z][a-z-]{0,31}$/),
  shortcuts: shortcutsSchema,
  theme: z.enum(THEMES),
  welcome: z.enum(WELCOMES),
}) satisfies z.ZodType<Preferences>;

export const thinkingLevelSchema = z.enum(MODEL_THINKING_LEVELS);

export const modelKeySchema = z.object({
  id: z.string().min(1),
  provider: z.string().min(1),
});

export const modelSchema = modelKeySchema.extend({
  thinkingLevel: thinkingLevelSchema.optional(),
});

export const planStepsSchema = z
  .array(
    z.object({
      status: z.enum(PLAN_STATUSES),
      text: z.string().trim().min(1).max(STEP_LENGTH),
    })
  )
  .max(PLAN_LIMIT);

export const positionSchema = z.object({
  accuracy: z.number().nonnegative(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export type Position = z.infer<typeof positionSchema>;

import {
  type AssistantMessage,
  type Models,
  contentText,
} from '@earendil-works/pi-ai';
import { getSupportedThinkingLevels } from '@earendil-works/pi-ai/models';
import type { ConversationId, ModelRef } from '@earendil-works/pi-durable';

export type HelperKind =
  | 'alert'
  | 'artifact'
  | 'compaction'
  | 'memory'
  | 'status'
  | 'title';

export type HelperUsage = (
  conversationId: ConversationId,
  kind: HelperKind,
  message: AssistantMessage
) => void;

const helpers: Partial<Record<string, string>> = {
  anthropic: 'claude-haiku-5-5',
  google: 'gemini-3.5-flash-lite',
  openai: 'gpt-6-luna',
  openrouter: 'anthropic/claude-haiku-5.5',
  'vercel-ai-gateway': 'anthropic/claude-haiku-5.5',
};

const THINKING_TOKENS = 2_000;

type HelperModel = ReturnType<typeof helperModels>[number];

type HelperRequest = {
  conversationId: ConversationId;
  input: string;
  maxTokens: number;
  onUsage: (message: AssistantMessage) => void;
  prompt: string;
  signal?: AbortSignal;
};

function sessionHeaders({ provider }: HelperModel, id: ConversationId) {
  return provider.startsWith('opencode')
    ? { headers: { 'x-opencode-session': `lab-${id}` } }
    : {};
}

export function helperOptions(model: HelperModel, maxTokens: number) {
  const [lowest] = getSupportedThinkingLevels(model);

  return lowest === undefined || lowest === 'off'
    ? { maxTokens }
    : { maxTokens: maxTokens + THINKING_TOKENS, reasoning: lowest };
}

export async function completeHelper(
  models: Models,
  [model, ...others]: readonly HelperModel[],
  request: HelperRequest
): Promise<{ message: AssistantMessage; text: string } | undefined> {
  if (!model) {
    return undefined;
  }

  const { conversationId, input, maxTokens, onUsage, prompt, signal } = request;

  const message = await models.completeSimple(
    model,
    {
      systemPrompt: prompt,
      messages: [{ content: input, role: 'user', timestamp: Date.now() }],
    },
    {
      ...helperOptions(model, maxTokens),
      ...sessionHeaders(model, conversationId),
      signal,
    }
  );

  onUsage(message);

  if (message.stopReason === 'error' && others.length > 0) {
    return completeHelper(models, others, request);
  }

  return { message, text: contentText(message.content, '').trim() };
}

export function helperModels(models: Models, ref: ModelRef | undefined) {
  if (!ref) {
    return [];
  }

  const ids = new Set([helpers[ref.provider] ?? ref.modelId, ref.modelId]);

  return [...ids].flatMap((id) => models.getModel(ref.provider, id) ?? []);
}

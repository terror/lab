import { assertNever } from '@lab/protocol/assert';

export type Part =
  | { type: 'text'; text: string }
  | { type: 'thinking'; thinking: string; redacted?: boolean }
  | {
      type: 'toolCall';
      id: string;
      name: string;
      arguments: Record<string, unknown>;
    };

export type Call = Extract<Part, { type: 'toolCall' }>;

type Content = string | readonly { type: string; text?: string }[];

export function contentText(content: Content | undefined) {
  if (content === undefined) {
    return '';
  }

  if (typeof content === 'string') {
    return content;
  }

  return content
    .map((part) => (part.type === 'text' ? (part.text ?? '') : ''))
    .join('');
}

export function visible(parts: readonly Part[]) {
  return parts.some((part) => {
    switch (part.type) {
      case 'text':
        return part.text.length > 0;
      case 'thinking':
        return false;
      case 'toolCall':
        return true;
      default:
        return assertNever(part);
    }
  });
}

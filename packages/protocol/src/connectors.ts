export const TOOL_CHOICES = ['allow', 'ask', 'off'] as const;

export type ToolChoice = (typeof TOOL_CHOICES)[number];

export type SavedToolChoice = ToolChoice | 'allowReads';

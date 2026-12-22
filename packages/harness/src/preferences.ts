export const THEMES = ['system', 'light', 'dark'] as const;

export const CHAT_SORTS = ['activity', 'created', 'title'] as const;

export type Preferences = {
  chatSort: (typeof CHAT_SORTS)[number];
  hints: string[];
  lineNumbers: boolean;
  theme: (typeof THEMES)[number];
};

export type Setting = Exclude<keyof Preferences, 'hints'>;

export const defaultPreferences: Preferences = {
  chatSort: 'activity',
  hints: [],
  lineNumbers: false,
  theme: 'system',
};

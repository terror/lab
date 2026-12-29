export const APP_TEST_ACTIONS = [
  'click',
  'gone',
  'press',
  'see',
  'type',
] as const;

export type AppTestStep = {
  do: (typeof APP_TEST_ACTIONS)[number];
  target: string;
  text?: string;
};

export const APP_KIT = 1;

export const appColors = [1, 2, 3, 4, 5, 6].map(
  (number) => `--chart-${number}`
);

export const appVariables = [
  '--background',
  '--foreground',
  '--card',
  '--muted-foreground',
  '--border',
  '--hover',
  '--tint',
  '--tint-foreground',
  '--destructive',
  '--radius',
  ...appColors,
];

export const appClasses = {
  app: 'the page: one centered column of sections. Put everything in it.',
  card: 'a bordered group. Never put one inside another.',
  chart: 'the box a chart canvas goes in.',
  danger: 'a button that deletes.',
  empty: 'nothing here yet: a strong title and one line.',
  field: 'a label element around its text and its control.',
  grid: 'equal columns that wrap.',
  grow: 'takes the space left in a row or list item.',
  icon: 'a square button with only an icon. Give it an aria-label.',
  list: 'a ul whose items are lines with a divider.',
  muted: 'secondary text.',
  primary: 'the one main button on screen.',
  quiet: 'a button without a border.',
  row: 'things side by side that wrap.',
  badge: 'a small label.',
  stack: 'things in a column, closer than sections.',
  stat: 'a number: a span label, a strong value and an optional small note.',
  switch: 'on a checkbox, for a setting that is on or off.',
  tabs: 'buttons that switch views, the current one with aria-pressed="true".',
  toolbar: 'a line with a title or tabs at the start and actions at the end.',
};

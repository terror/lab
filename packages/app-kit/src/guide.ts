import guide from './guide/guide.md' with { type: 'text' };
import readingLog from './guide/reading-log.html' with { type: 'text' };
import tweaks from './guide/tweaks.html' with { type: 'text' };
import { appClasses, appVariables } from './kit';
import { fillTemplate } from './template';

const classes = Object.entries(appClasses)
  .map(([name, use]) => `- ${name}: ${use}`)
  .join('\n');

export const appGuide = fillTemplate(guide.trimEnd(), {
  classes,
  readingLog: readingLog.trimEnd(),
  tweaks: tweaks.trimEnd(),
  variables: appVariables.join(', '),
});

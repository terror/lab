import type { PictureName } from '@/components/ui/sample-pictures';
import { connectorServices } from '@lab/protocol/connectors';

import type { Ready } from './capabilities';
import type { Connector } from './connectors';

const PERSONAL = 2;

export type Sample = {
  caption: string;
  picture: PictureName;
  prompt: string;
  title: string;
};

export function homeSamples({ images }: Ready): Sample[] {
  const poster =
    'a vintage travel poster for our sofa, as if it were a seaside resort. Blue sofa on the sand, a beach umbrella between the cushions, a big low sun, and the word SOFA across the top.';

  return [
    {
      caption: 'An app that remembers',
      picture: 'monster',
      prompt:
        'Build a small app with a monster that eats finished chores. Start with three ordinary chores, let us add more and tick them off by name, and remember who fed it. Make the monster look hungrier each day nothing gets done.',
      title: 'A monster that eats chores',
    },
    {
      caption: 'A picture from a sentence',
      picture: 'poster',
      prompt: images
        ? `Make an image of ${poster}`
        : `Build a page that draws ${poster}`,
      title: 'A travel poster for the sofa',
    },
    {
      caption: 'Research from both sides',
      picture: 'scale',
      prompt:
        'Is rinsing plates before the dishwasher worth it? Have one subagent make the case for and one the case against, then send a third to check their claims. Give me a verdict.',
      title: 'Put pre-rinsing on trial',
    },
  ];
}

export function scheduledSamples({ images, web }: Ready): Sample[] {
  const postcard =
    'Every Sunday at 10 AM, pick a small town you haven’t picked before and write me a postcard from it, with three true sentences about what it is known for.';

  return [
    {
      caption: 'Weekdays at 5 PM',
      picture: 'dinner',
      prompt:
        'Every weekday at 5 PM, give us one question to argue about at dinner. No politics, no homework, no repeats.',
      title: 'One question for dinner',
    },
    web
      ? {
          caption: 'Checks daily, quiet until there is one',
          picture: 'comet',
          prompt:
            'Every day at 6 PM, search for a comet, eclipse or meteor shower I could see without a telescope this week, guessing my region from my timezone. Only tell me when there is something new, and say where and when to look.',
          title: 'Only wake me for a comet',
        }
      : {
          caption: 'Checks daily, quiet until there is one',
          picture: 'moon',
          prompt:
            'Every day at 6 PM, work out the phase of the moon. Only tell me when it is full tonight, with one thing worth knowing about that month’s moon.',
          title: 'Only wake me for a full moon',
        },
    {
      caption: 'Sundays at 10 AM',
      picture: 'postcard',
      prompt: images ? `${postcard} Make a picture for the front.` : postcard,
      title: 'A postcard from somewhere',
    },
  ];
}

const monster: Sample = {
  caption: 'An app that remembers',
  picture: 'monster',
  prompt:
    'Build a small app with a monster that eats finished chores. Start with three ordinary chores, let us add more and tick them off by name, and remember who fed it.',
  title: 'A monster that eats chores',
};

const tasks: Sample = {
  caption: 'Uses your Todoist',
  picture: 'scale',
  prompt:
    'Look through my Todoist tasks. What should I do today, what can wait, and what can I drop?',
  title: 'Sort out my tasks',
};

export const landingSamples: Sample[] = [
  {
    caption: 'Remembers what you tell it',
    picture: 'dinner',
    prompt:
      'Remember that we don’t like …, then plan five quick dinners for this week.',
    title: 'Dinners we all like',
  },
  tasks,
  monster,
];

const personal = new Map<string, Sample>([
  [
    connectorServices.gmail.url,
    {
      caption: 'Uses your Gmail',
      picture: 'postcard',
      prompt:
        'Which emails from this week still need a reply from me? Put the most urgent first.',
      title: 'What needs a reply?',
    },
  ],
  [connectorServices.todoist.url, tasks],
  [
    connectorServices.notion.url,
    {
      caption: 'Uses your Notion',
      picture: 'poster',
      prompt: 'Search my Notion pages for …',
      title: 'Find it in my notes',
    },
  ],
  [
    connectorServices.github.url,
    {
      caption: 'Uses your GitHub',
      picture: 'comet',
      prompt: 'Which pull requests are waiting for my review?',
      title: 'What’s waiting on me?',
    },
  ],
]);

const starters: Sample[] = [
  {
    caption: 'An answer you can change',
    picture: 'dinner',
    prompt:
      'Plan five quick dinners for this week. Use up what we already have: …',
    title: 'Dinners for the week',
  },
  monster,
  {
    caption: 'Checks daily, quiet until there is one',
    picture: 'moon',
    prompt:
      'Every day at 6 PM, work out the phase of the moon. Only tell me when it is full tonight.',
    title: 'Only wake me for a full moon',
  },
];

export function welcomeSamples(
  connectors: readonly Pick<Connector, 'state' | 'url'>[]
): Sample[] {
  const connected = connectors
    .filter(({ state }) => state.kind === 'connected')
    .flatMap(({ url }) => personal.get(url) ?? [])
    .slice(0, PERSONAL);

  return [...connected, ...starters.slice(connected.length)];
}

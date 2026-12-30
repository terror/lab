type Answer = {
  body: string;
  lead: string;
  link?: { href: string; text: string };
  working?: string;
};

export const questions = {
  what: 'What is this?',
  made: 'Show me something you made',
  away: 'What do you do when I’m not here?',
  who: 'Who sees my chats?',
  door: 'Can I get in?',
};

export type Question = keyof typeof questions;

export const answers = {
  what: {
    lead: 'An assistant you talk to in a chat',
    body: 'I search the web, read files and pictures, find the way on a map and remember what you tell me. For a bigger question, I can send subagents to look into several sides.',
  },
  made: {
    working: 'Building an app',
    lead: 'A monster that eats finished chores',
    body: 'Ask for an app in one sentence, and it updates live on everyone’s screen and outlives the chat on your home page. This one is an example.',
  },
  away: {
    working: 'Scheduling a task',
    lead: 'I keep watch, and mostly say nothing',
    body: 'Give me a time, or something to watch for, and I stay quiet until there is news. I can also work with Gmail, GitHub, Notion, Todoist and others, once you connect them.',
  },
  who: {
    lead: 'You, and anyone you share one with',
    body: 'Everyone in a shared chat sees all of it, including what I looked up. There are no ads, and your data isn’t sold or used to train AI models.',
  },
  door: {
    lead: 'Yes, if your Google account is invited',
    body: 'Ask the admin for an invite. After that I’m in your browser, on your phone’s home screen and in a Mac app.',
  },
  data: {
    lead: 'Your data isn’t sold or used to train AI models',
    body: 'There are no ads either. AI providers and the companies that host Lab do handle messages, as the privacy page explains.',
    link: { href: '/privacy.html', text: 'Read the privacy page' },
  },
  invite: {
    lead: 'Ask the admin for an invite',
    body: 'There is no form to fill in and no list to join. Once your Google account is invited, continue with Google.',
  },
  desk: {
    lead: 'Yes, in the browser or the Mac app',
    body: 'On a phone, add me to your home screen.',
  },
  maker: {
    lead: 'One person runs Lab for family and friends',
    body: 'That person is the admin, who also decides who is invited. The code is public.',
    link: {
      href: 'https://github.com/terror/lab',
      text: 'See the code on GitHub',
    },
  },
  phone: {
    lead: 'On a phone, add me to your home screen',
    body: 'I run in the browser, so there is no separate iPhone or Android app. There is one for the Mac.',
  },
  map: {
    lead: 'I can find the way on a map',
    body: 'Once you’re in, ask for a place or for directions. This page has no map to show.',
  },
  web: {
    lead: 'Yes, I search the web',
    body: 'For a bigger question, I can send subagents to look into several sides.',
  },
  files: {
    lead: 'Yes, I read files and pictures',
    body: 'Once you’re in, add one to a chat and ask about it.',
  },
  image: {
    lead: 'Yes, I make images',
    body: 'The comet under “What is this?” is an example of one.',
  },
  email: {
    lead: 'Only if you connect Gmail',
    body: 'I can’t read it before that. You choose which services I work with.',
  },
  memory: {
    lead: 'I remember what you tell me',
    body: 'You can read it, change it or ask me to forget it. This page is only an example and remembers nothing.',
  },
  connect: {
    lead: 'I work with services you connect',
    body: 'They are Gmail, GitHub, Notion, Todoist, Linear, Airtable, Sentry, Vercel, Cloudflare, Railway and Render.',
  },
  computer: {
    lead: 'Yes, on your own Mac, through the Mac app',
    body: 'Some accounts also have a private cloud computer. I ask before moving between them.',
  },
  lost: {
    lead: 'That isn’t on this page',
    body: 'The answers here were written in advance.',
  },
} satisfies Record<string, Answer>;

export type Topic = keyof typeof answers;

const hints: [Topic, RegExp][] = [
  ['who', /\bchats?\b.*\bprivate\b|\bprivate\b.*\bchats?\b/],
  [
    'data',
    /\bdata\b|priva|\bsafe|\bsecur|\bsecret|\bsell|\bsold\b|\bads?\b|advert|\btrain(ed|ing)?\b|\btrust|\bhack/,
  ],
  [
    'who',
    /\bshar(e|es|ed|ing)\b|@lab|\bwho\b.*\b(sees?|reads?)\b|\b(sees?|reads?)\b.*\b(chats?|messages?)\b/,
  ],
  [
    'invite',
    /\binvit|wait ?list|\bhow\b.*\b(get in|join|sign (in|up)|log ?in)\b/,
  ],
  [
    'door',
    /\bget in\b|let me in|\bcome in\b|\bjoin\b|\bsign (in|up)\b|\blog ?in\b|\baccounts?\b|\b(get|have|need|request) access\b/,
  ],
  [
    'maker',
    /\bwho (made|makes|built|runs?|owns?|created|wrote|develop)|\bwho.*\b(admin|behind|owner)\b|open.?source|source code/,
  ],
  [
    'lost',
    /\bhow much (is|does|do|will|for)\b|\bpric|\bcosts?\b|\bfree\b|\bpay|subscription/,
  ],
  ['memory', /\bremember|\bmemor|\bforget/],
  ['email', /\be-?mails?\b|\bgmail\b|\binbox\b/],
  [
    'computer',
    /\b(run|write|execute)\b.*\b(code|commands?|scripts?|programs?)\b|cloud computer/,
  ],
  [
    'image',
    /\b(make|draw|paint|create|generate)\b.*\b(pictures?|images?|photos?|drawings?|comet)\b|\bdraw\b/,
  ],
  [
    'phone',
    /phone|\bios\b|\bandroid\b|\bipad\b|\btablet|\bmobile\b|home screen|app store|\binstall/,
  ],
  [
    'desk',
    /\bmac(book|os)?\b|\bwindows\b|\bdesktop\b|\blaptop\b|\bcomputer\b|\bbrowser\b/,
  ],
  ['map', /\bmaps?\b|\bdirections?\b|\broutes?\b|\bnear(by| me)\b|\bway to\b/],
  [
    'away',
    /\bschedul|\bremind|\bwatch|\baway\b|\basleep\b|\bevery (day|week|month|hour|morning|evening|night)|not here|\bcomet\b/,
  ],
  [
    'web',
    /\bweb\b|\binternet\b|\bonline\b|\bsearch|\bbrowse\b|\blook (it |things? |something )?up\b/,
  ],
  [
    'files',
    /\bfiles?\b|\bpdfs?\b|\bdocuments?\b|\bpictures?\b|\bimages?\b|\bphotos?\b|\bspreadsheets?\b|\bupload/,
  ],
  [
    'connect',
    /\bconnect|\bnotion\b|\btodoist\b|\bgithub\b|\blinear\b|\bairtable\b|\bsentry\b|\bvercel\b|\bcloudflare\b|\brailway\b/,
  ],
  [
    'made',
    /\bmade\b|\bmake\b|\bapps?\b|\bbuild|\bbuilt\b|show me something|\bmonster\b|\bchores?\b/,
  ],
  [
    'what',
    /what (is|are) (this|that|lab|you)\b|what(’s|'s) (this|lab)\b|what can (you|it|lab|i)\b|what do(es)? (you|it|lab) do\b|who are you|\bhow does (this|it|lab) work\b|^(help|hi|hey|hello)\b/,
  ],
];

export function topicOf(text: string): Topic {
  const asked = text.toLowerCase();

  return hints.find(([, pattern]) => pattern.test(asked))?.[0] ?? 'lost';
}

export function isQuestion(topic: Topic): topic is Question {
  return topic in questions;
}

export function answerTo(topic: Topic, left: number): Answer {
  const answer = answers[topic];

  if (topic !== 'lost') {
    return answer;
  }

  const next =
    left > 0
      ? 'Pick a question below, or ask the admin.'
      : 'The admin can help with the rest.';

  return { ...answer, body: `${answer.body} ${next}` };
}

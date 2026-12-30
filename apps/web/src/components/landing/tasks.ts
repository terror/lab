import type { Decision } from '@/components/asks/approval-prompt';

export type StepBody =
  | { command: string; kind: 'terminal'; output: string }
  | { kind: 'code'; text: string }
  | { kind: 'passage'; text: string };

export type Step = {
  active: string;
  body?: StepBody;
  done: string;
  ms: number;
  plan: number;
  subagents?: { rank: number; report: string; title: string }[];
  summary?: string;
  work: 'running' | 'searching' | 'thinking' | 'writing';
};

type Source = { href: string; label: string };

type Ending = {
  answer: string[];
  asked: string;
  left?: number;
  plan: string[];
  sources?: Source[];
  steps: Step[];
  worked: string;
};

type Task = Record<Decision, Ending> & {
  ask: { action: string; active: string; plan: number; summary: string[] };
  before: Step[];
  kind: string;
  note: string;
  plan: string[];
  request: string;
  title: string;
};

export type TaskName = 'backup' | 'database';

const planned = {
  active: 'Updating the plan',
  done: 'Updated the plan',
  ms: 700,
  work: 'thinking',
} as const;

const sources = [
  { href: 'https://sqlite.org/whentouse.html', label: 'sqlite.org' },
  { href: 'https://duckdb.org/why_duckdb', label: 'duckdb.org' },
  {
    href: 'https://www.postgresql.org/docs/current/mvcc-intro.html',
    label: 'postgresql.org',
  },
];

const verdict = [
  'Use SQLite. One meter writing once a second is light work for a single file, and there is no server to look after.',
  'If the charts get slow, open the same file with DuckDB, which is built for that kind of question. Postgres earns its upkeep once several programs write at the same time.',
];

const backupPlan = [
  'Look up what code 23 means',
  'Read the log and the script',
  'Fix the script',
  'Run the backup again',
];

const databasePlan = [
  'Read up on all three at once',
  'Pick one for this job',
  'Watch for its new releases',
];

export const tasks: Record<TaskName, Task> = {
  backup: {
    approved: {
      answer: [
        'Fixed, and the backup just finished without an error.',
        'The folder is called “Family photos”, and the script used its path without quotes. The space cut it in two, so rsync looked for two folders that don’t exist. I put the quotes in.',
      ],
      asked: 'Moved to your Mac',
      plan: backupPlan,
      steps: [
        {
          active: 'Running tail -3 backup.log on your Mac',
          body: {
            command: 'tail -3 backup.log',
            kind: 'terminal',
            output: [
              'rsync: link_stat "/Users/ana/Family" failed: No such file or directory (2)',
              'rsync: link_stat "/Users/ana/backup/photos" failed: No such file or directory (2)',
              'rsync error: some files/attrs were not transferred (code 23)',
            ].join('\n'),
          },
          done: 'Ran tail -3 backup.log on your Mac',
          ms: 1_400,
          plan: 1,
          summary: 'exit 0 · 0.1s',
          work: 'running',
        },
        {
          active: 'Reading a file on your Mac',
          body: {
            kind: 'code',
            text: [
              '#!/bin/bash',
              'source="$HOME/Family photos"',
              'target=/Volumes/Backup',
              'rsync -a $source $target',
            ].join('\n'),
          },
          done: 'Read backup.sh on your Mac',
          ms: 1_400,
          plan: 1,
          summary: '89 characters',
          work: 'searching',
        },
        {
          active: 'Editing a file on your Mac',
          body: {
            kind: 'code',
            text: '- rsync -a $source $target\n+ rsync -a "$source" "$target"',
          },
          done: 'Edited backup.sh on your Mac',
          ms: 1_600,
          plan: 2,
          summary: '93 B',
          work: 'writing',
        },
        {
          active: 'Running ./backup.sh && ls /Volumes/Backup on your Mac',
          body: {
            command: './backup.sh && ls /Volumes/Backup',
            kind: 'terminal',
            output: 'Family photos',
          },
          done: 'Ran ./backup.sh && ls /Volumes/Backup on your Mac',
          ms: 2_600,
          plan: 3,
          summary: 'exit 0 · 94.6s',
          work: 'running',
        },
      ],
      worked: '2m 21s',
    },
    ask: {
      action: 'Move this chat to your Mac',
      active: 'Moving to your Mac',
      plan: 1,
      summary: [
        'The backup script and its log are there.',
        'Works in /Users/ana/backup on Ana’s MacBook',
      ],
    },
    before: [
      { ...planned, plan: 0 },
      {
        active: 'Reading a page',
        body: { kind: 'passage', text: '23: Partial transfer due to error' },
        done: 'Read “rsync(1) manpage”',
        ms: 1_500,
        plan: 0,
        summary: 'download.samba.org',
        work: 'searching',
      },
    ],
    denied: {
      answer: [
        'I’ll stay off your Mac, so I haven’t seen the script or its log.',
        'Code 23 means rsync ran but couldn’t copy everything. The lines just above it in the log name what it missed. Paste those here and I’ll work out the fix with you.',
      ],
      asked: 'Didn’t move this chat',
      left: 1,
      plan: ['Look up what code 23 means', 'Read the log once you paste it'],
      steps: [{ ...planned, plan: 1 }],
      worked: '24s',
    },
    kind: 'Code, on a computer',
    note: 'Lab runs code on your own Mac, through the Mac app. Some accounts also have a private cloud computer. It asks before moving between them. This Mac is set to let it work in one folder without asking about each command.',
    plan: backupPlan,
    request:
      'The photo backup on my Mac fails every night with rsync code 23. Find out why and fix it.',
    title: 'Fix a backup that keeps failing',
  },
  database: {
    approved: {
      answer: verdict,
      asked: 'Scheduled “SQLite releases”',
      plan: databasePlan,
      sources,
      steps: [],
      worked: '1m 48s',
    },
    ask: {
      action: 'Schedule “SQLite releases”',
      active: 'Scheduling a task',
      plan: 2,
      summary: [
        'Every Monday at 9:00 AM, London time',
        'Tells you only when something changes',
        'Check sqlite.org for a new release and sum up what changed.',
      ],
    },
    before: [
      { ...planned, plan: 0 },
      {
        active: 'Delegating work',
        done: 'Delegated work',
        ms: 1_500,
        plan: 0,
        subagents: [
          {
            rank: 1,
            report:
              'One file and no server. Any number of programs can read at once, and one can write at a time.',
            title: 'SQLite',
          },
          {
            rank: 0,
            report:
              'Runs inside your program and is built for analysis, such as totals over a whole table. It can open a SQLite file.',
            title: 'DuckDB',
          },
          {
            rank: 2,
            report:
              'A server that many programs can write to at once. Reading never blocks writing. It is one more thing to run and upgrade.',
            title: 'Postgres',
          },
        ],
        work: 'thinking',
      },
      { ...planned, plan: 1 },
    ],
    denied: {
      answer: [...verdict, 'I didn’t schedule anything.'],
      asked: 'Didn’t schedule a task',
      plan: databasePlan.slice(0, -1),
      sources,
      steps: [{ ...planned, plan: 1 }],
      worked: '1m 51s',
    },
    kind: 'Research, with three subagents',
    note: 'Open a subagent to read its report.',
    plan: databasePlan,
    request:
      'SQLite, DuckDB or Postgres for logging our home’s energy use, one reading a second? Tell me when the one you pick has a new release.',
    title: 'Choose a database',
  },
};

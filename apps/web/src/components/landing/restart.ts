type Job = { checked?: boolean; ticks: number; title: string };

type Tick = { run: boolean; lab: boolean; tab: boolean };

type Log = { failed?: boolean; title: string };

export type Demo = {
  down: number;
  jobs: readonly Job[];
  log: readonly Log[];
  progress: number;
  strip: readonly Tick[];
  tab: boolean;
};

const DOWN_TICKS = 5;

const check: Job = {
  ticks: 5,
  title: 'Check which readings are already in',
};

export const jobs: readonly Job[] = [
  { ticks: 7, title: 'Read readings.csv' },
  {
    checked: true,
    ticks: 12,
    title: 'Run python import.py',
  },
  { ticks: 8, title: 'Write the answer' },
];

export const ready: Demo = {
  down: 0,
  jobs: [],
  log: [],
  progress: 0,
  strip: [],
  tab: true,
};

export function begin(demo: Demo): Demo {
  return { ...ready, jobs, tab: demo.tab };
}

export function busy({ down, jobs: [job] }: Demo) {
  return down > 0 || job !== undefined;
}

export function restart(demo: Demo): Demo {
  const [job, ...others] = demo.jobs;

  if (demo.down > 0) {
    return demo;
  }

  const down = { ...demo, down: DOWN_TICKS, progress: 0 };

  if (!job?.checked || demo.progress === 0) {
    return down;
  }

  return {
    ...down,
    jobs: [check, job, ...others],
    log: [...demo.log, { failed: true, title: job.title }],
  };
}

export function advance(demo: Demo): Demo {
  const { down, jobs: queue, log, progress, strip, tab } = demo;

  const [job, ...others] = queue;

  if (down > 0) {
    return {
      ...demo,
      down: down - 1,
      strip: [...strip, { run: false, lab: false, tab }],
    };
  }

  if (!job) {
    return demo;
  }

  const moved = {
    ...demo,
    progress: progress + 1,
    strip: [...strip, { run: true, lab: true, tab }],
  };

  return moved.progress < job.ticks
    ? moved
    : {
        ...moved,
        jobs: others,
        log: [...log, { title: job.title }],
        progress: 0,
      };
}

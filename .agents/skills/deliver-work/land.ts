#!/usr/bin/env bun

const INTERVAL = 15_000;
const LIVE_TIMEOUT = 20 * 60_000;
const ORIGIN = 'https://lab.scalzulli.com';
const REPO = 'terror/lab';

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

async function run(...command) {
  const child = Bun.spawn(command, { stderr: 'pipe', stdout: 'pipe' });

  const [errors, output, code] = await Promise.all([
    new Response(child.stderr).text(),
    new Response(child.stdout).text(),
    child.exited,
  ]);

  return { code, errors: errors.trim(), output: output.trim() };
}

async function api(path) {
  for (let attempt = 1; ; attempt += 1) {
    const { code, errors, output } = await run('gh', 'api', path);

    if (code === 0) {
      return JSON.parse(output);
    }

    if (attempt === 4) {
      throw new Error(`${path}: ${errors}`);
    }

    await Bun.sleep(attempt * 2000);
  }
}

async function requiredChecks() {
  const rules = await api(`repos/${REPO}/rules/branches/master`);

  return rules
    .filter(({ type }) => type === 'required_status_checks')
    .flatMap(({ parameters }) => parameters.required_status_checks)
    .map(({ context }) => context);
}

async function checkRuns(sha) {
  const { check_runs: runs } = await api(
    `repos/${REPO}/commits/${sha}/check-runs?per_page=100`
  );

  return runs;
}

async function waitForChecks(number, sha) {
  const required = await requiredChecks();

  for (let last = ''; ; await Bun.sleep(INTERVAL)) {
    const [pull, runs] = await Promise.all([
      api(`repos/${REPO}/pulls/${number}`),
      checkRuns(sha),
    ]);

    if (pull.state !== 'open') {
      fail(`#${number} is ${pull.merged ? 'already merged' : 'closed'}`);
    }

    if (pull.head.sha !== sha) {
      fail(`#${number} got a new commit while its checks ran, so land it again`);
    }

    if (pull.mergeable === false) {
      fail(`#${number} conflicts with master, so rebase it and verify it again`);
    }

    const failed = runs.filter(
      ({ conclusion, status }) =>
        status === 'completed' &&
        !['neutral', 'skipped', 'success'].includes(conclusion)
    );

    if (failed.length > 0) {
      fail(
        `#${number} failed ${failed.map(({ html_url: url, name }) => `${name} (${url})`).join(', ')}`
      );
    }

    const passed = new Set(
      runs
        .filter(({ status }) => status === 'completed')
        .map(({ name }) => name)
    );

    const waiting = [
      ...new Set([
        ...required.filter((name) => !passed.has(name)),
        ...runs
          .filter(({ status }) => status !== 'completed')
          .map(({ name }) => name),
      ]),
    ].toSorted();

    if (waiting.length === 0) {
      return;
    }

    if (waiting.join() !== last) {
      last = waiting.join();
      console.log(`#${number} waits for ${waiting.join(', ')}`);
    }
  }
}

async function inspect(number) {
  const pull = await api(`repos/${REPO}/pulls/${number}`);
  const { sha } = pull.head;

  if (pull.state !== 'open' || pull.draft) {
    fail(`#${number} is not open for merging`);
  }

  if (pull.base.ref !== 'master') {
    fail(`#${number} merges into ${pull.base.ref}, not master`);
  }

  if (/^hint:/m.test(`${pull.title}\n${pull.body ?? ''}`)) {
    fail(`#${number} has a hint from gh in its title or description`);
  }

  const [{ commit }, files] = await Promise.all([
    api(`repos/${REPO}/commits/${sha}`),
    api(`repos/${REPO}/pulls/${number}/files?per_page=100`),
  ]);

  if (!commit.verification.verified) {
    fail(`#${number} has an unsigned commit`);
  }

  if (
    pull.labels.some(({ name }) => name === 'user-facing') &&
    !files.some(({ filename }) =>
      new RegExp(`^changelog/.+/${number}\\.md$`).test(filename)
    )
  ) {
    fail(`#${number} is user-facing but has no changelog entry`);
  }

  return { sha, title: pull.title };
}

async function merge(number, { sha, title }) {
  const { code, errors } = await run(
    'gh', 'pr', 'merge', String(number), '--repo', REPO, '--squash',
    '--match-head-commit', sha, '--subject', `${title} (#${number})`
  );

  const pull = await api(`repos/${REPO}/pulls/${number}`);

  if (!pull.merged) {
    fail(`#${number} did not merge (gh exited with ${code}): ${errors}`);
  }

  const { commit } = await api(
    `repos/${REPO}/commits/${pull.merge_commit_sha}`
  );

  const [subject] = commit.message.split('\n');

  if (subject !== `${title} (#${number})`) {
    fail(`#${number} merged as “${subject}”`);
  }

  console.log(`#${number} merged as ${pull.merge_commit_sha.slice(0, 8)}`);

  return pull.merge_commit_sha;
}

async function liveCommit() {
  const response = await fetch(`${ORIGIN}/api/version`).catch(() => undefined);

  if (!response?.ok) {
    return undefined;
  }

  const { version } = await response.json();

  return version;
}

async function waitUntilLive(sha) {
  const deadline = Date.now() + LIVE_TIMEOUT;

  for (let last; Date.now() < deadline; await Bun.sleep(INTERVAL)) {
    const live = await liveCommit();

    if (live === undefined || live === last) {
      continue;
    }

    last = live;

    const { status } = await api(`repos/${REPO}/compare/${sha}...${live}`);

    if (status === 'ahead' || status === 'identical') {
      console.log(`live at ${ORIGIN} in ${live.slice(0, 8)}`);
      return;
    }

    console.log(`waiting for the deploy, ${live.slice(0, 8)} is live`);
  }

  fail(`${sha.slice(0, 8)} is merged but was not live after 20 minutes`);
}

const numbers = process.argv.slice(2).map(Number);

if (numbers.length === 0 || !numbers.every(Number.isInteger)) {
  fail('usage: land.ts NUMBER...');
}

let merged;

for (const number of numbers) {
  const pull = await inspect(number);

  await waitForChecks(number, pull.sha);

  merged = await merge(number, pull);
}

await waitUntilLive(merged);

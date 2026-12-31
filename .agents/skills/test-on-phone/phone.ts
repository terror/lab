#!/usr/bin/env bun

import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APPS = {
  home: 'com.apple.springboard',
  lab: 'com.apple.webapp',
  safari: 'com.apple.mobilesafari',
};

const MISSED = ['hidden', 'missing', 'nothing is focused', 'unknown'];

const [name, verb, ...args] = process.argv.slice(2);

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

if (!/^[a-z0-9-]+$/.test(name ?? '') || !verb) {
  fail('usage: phone.ts NAME VERB [ARGUMENTS]');
}

const app = APPS[process.env.APP ?? 'lab'] ?? fail('APP is home, lab or safari');
const directory = join(tmpdir(), `lab-phone-${name}`);
const commands = join(directory, 'commands');
const device = `lab-${name}`;

function run(...command) {
  const { exitCode, stderr, stdout } = Bun.spawnSync(command);

  if (exitCode !== 0) {
    fail(`${command.slice(0, 4).join(' ')}: ${stderr.toString().slice(-1500)}`);
  }

  return stdout.toString();
}

function simctl(action, ...rest) {
  return run('xcrun', 'simctl', action, device, ...rest);
}

function exists() {
  const { devices } = JSON.parse(
    run('xcrun', 'simctl', 'list', 'devices', '--json')
  );

  return Object.values(devices)
    .flat()
    .some((candidate) => candidate.name === device);
}

async function waitFor(path, seconds) {
  for (let waited = 0; waited < seconds * 20; waited += 1) {
    if (existsSync(path)) {
      return true;
    }

    await Bun.sleep(50);
  }

  return false;
}

async function send(command) {
  if (!existsSync(join(commands, 'up'))) {
    fail(`the driver isn't running, so run \`phone.ts ${name} up\` first`);
  }

  const counter = join(directory, 'next');
  const index = existsSync(counter) ? Number(await readFile(counter, 'utf8')) : 0;
  const path = join(commands, String(index));

  await writeFile(counter, String(index + 1));
  await writeFile(`${path}.new`, JSON.stringify({ app, ...command }));
  await rename(`${path}.new`, `${path}.json`);

  if (!(await waitFor(`${path}.out`, 240))) {
    fail(`the driver didn't answer, see ${join(directory, 'driver.log')}`);
  }

  return readFile(`${path}.out`, 'utf8');
}

async function up(model = 'iPhone 18 Pro') {
  if (!exists()) {
    run('xcrun', 'simctl', 'create', device, model);
  }

  Bun.spawnSync(['xcrun', 'simctl', 'boot', device]);
  simctl('bootstatus', '-b');

  simctl(
    'spawn', 'defaults', 'write', 'com.apple.Preferences',
    'DidShowContinuousPathIntroduction', '-bool', 'true'
  );

  await rm(directory, { force: true, recursive: true });
  await mkdir(commands, { recursive: true });

  const log = Bun.file(join(directory, 'driver.log'));

  const child = Bun.spawn(
    [
      'xcodebuild', 'test', '-project', join(import.meta.dir, 'Driver.xcodeproj'),
      '-scheme', 'Driver', '-destination', `platform=iOS Simulator,name=${device}`,
      '-derivedDataPath', join(tmpdir(), 'lab-phone-build', name),
    ],
    {
      env: { ...process.env, TEST_RUNNER_DRIVER_DIRECTORY: commands },
      stderr: log,
      stdout: log,
    }
  );

  child.unref();

  if (!(await waitFor(join(commands, 'up'), 300))) {
    fail(`the driver didn't start, see ${join(directory, 'driver.log')}`);
  }

  return `${device} is up`;
}

async function down() {
  if (existsSync(join(commands, 'up'))) {
    await send({ do: 'stop' });
  }

  if (exists()) {
    Bun.spawnSync(['xcrun', 'simctl', 'shutdown', device]);
    simctl('delete');
  }

  await rm(directory, { force: true, recursive: true });
  await rm(join(tmpdir(), 'lab-phone-build', name), { force: true, recursive: true });

  return `${device} is gone`;
}

async function tapInSafari(label) {
  await Bun.sleep(1500);

  const found = await send({ app: APPS.safari, do: 'find', label, tap: true });

  return !MISSED.includes(found);
}

async function openShareSheet() {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (
      (await tapInSafari('MoreMenuButton')) &&
      (await tapInSafari('ShareButton'))
    ) {
      return;
    }

    await send({ do: 'tap', x: 200, y: 60 });
  }

  fail('Safari never offered to share the page');
}

async function install(url) {
  simctl('openurl', url);

  await openShareSheet();

  for (const label of ['View More', 'Add to Home Screen', 'Add']) {
    if (!(await tapInSafari(label)) && !(await tapInSafari(label))) {
      fail(`Safari has no \`${label}\` button, so take a \`shot\` and go on by hand`);
    }
  }

  await Bun.sleep(3000);

  return launch();
}

async function launch() {
  const icon = { app: APPS.home, do: 'find', label: 'Lab' };

  await send({ do: 'home' });
  await Bun.sleep(1500);

  for (let page = 0; page < 3; page += 1) {
    if (!MISSED.includes(await send({ ...icon, tap: true }))) {
      const deadline = Date.now() + 120_000;

      while (Date.now() < deadline) {
        const menu = { app: APPS.lab, do: 'find', label: 'Open menu' };

        if (!MISSED.includes(await send(menu))) {
          return 'Lab is open from the home screen';
        }
      }

      fail('Lab opened but its page never showed, so take a `shot`');
    }

    await send({ do: 'drag', speed: 1500, x: 330, x2: 60, y: 500, y2: 500 });
    await Bun.sleep(1000);
  }

  fail('Lab is not on the home screen, so take a `shot`');
}

async function record(path, seconds) {
  const child = Bun.spawn(
    ['xcrun', 'simctl', 'io', device, 'recordVideo', '--codec', 'h264', '--force', path],
    { stderr: 'ignore', stdout: 'ignore' }
  );

  await Bun.sleep(Number(seconds) * 1000);
  child.kill('SIGINT');
  await child.exited;

  return path;
}

function shot(path) {
  simctl('io', 'screenshot', path);
  run('sips', '-Z', '1100', path);

  return path;
}

const [x, y, x2, y2, speed, hold] = args.map(Number);

const verbs = {
  down,
  drag: () => send({ do: 'drag', hold, speed: speed || 900, x, x2, y, y2 }),
  find: () => send({ do: 'find', index: y || 0, label: args[0] }),
  home: () => send({ do: 'home' }),
  install: () => install(args[0]),
  launch,
  open: () => simctl('openurl', args[0]),
  pinch: () => send({ do: 'pinch', scale: x }),
  press: () => send({ do: 'press', seconds: x2 || 0.8, x, y }),
  record: () => record(...args),
  rotate: () => send({ do: 'rotate', to: args[0] }),
  shot: () => shot(args[0]),
  simctl: () => simctl(...args),
  tap: () =>
    Number.isNaN(x)
      ? send({ do: 'find', index: y || 0, label: args[0], tap: true })
      : send({ do: 'tap', x, y }),
  terminate: () => send({ do: 'terminate' }),
  textsize: () => simctl('ui', 'content_size', args[0]),
  theme: () => simctl('ui', 'appearance', args[0]),
  tree: () => send({ do: 'tree' }),
  type: () => send({ do: 'type', text: args.join(' ') }),
  up: () => up(...args),
};

if (!verbs[verb]) {
  fail(`\`${verb}\` is not one of ${Object.keys(verbs).join(', ')}`);
}

const result = await verbs[verb]();

console.log(result);

if (MISSED.includes(result)) {
  process.exitCode = 1;
}

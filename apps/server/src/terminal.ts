#!/usr/bin/env bun
import { env } from './env';

function backupFolder() {
  if (!env.LAB_BACKUP_PATH) {
    throw new Error('Set `LAB_BACKUP_PATH` to the folder to keep backups in');
  }

  return env.LAB_BACKUP_PATH;
}

function isRunning() {
  return fetch(`http://127.0.0.1:${process.env.PORT ?? 3000}/api/health`).then(
    ({ ok }) => ok,
    () => false
  );
}

async function finishInterrupted(folder: string) {
  const { finishRestore } = await import('./backups/service');

  const name = await finishRestore(folder);

  if (name) {
    console.log(`Finished going back to ${name}, which had been cut off`);
  }
}

async function backup(option?: string) {
  if (option !== '--before-update') {
    const folder = backupFolder();

    if (!(await isRunning())) {
      await finishInterrupted(folder);
    }

    const { backUp } = await import('./backups/service');

    console.log(`Saved the backup ${await backUp(folder)}`);

    return;
  }

  if (!env.LAB_BACKUP_PATH) {
    return;
  }

  await finishInterrupted(env.LAB_BACKUP_PATH);

  const { backUpBeforeUpdate } = await import('./backups/service');

  const saved = await backUpBeforeUpdate(env.LAB_BACKUP_PATH);

  if (saved) {
    console.log(`Saved the backup ${saved}`);
  }
}

async function link() {
  const { passwordLink, passwordsOn } = await import('./account/passwords');

  if (!passwordsOn()) {
    throw new Error('People sign in to this Lab with Google, not a password');
  }

  console.log(await passwordLink(env.LAB_ADMIN_EMAIL));
}

async function restoreBackup(name = '') {
  if (await isRunning()) {
    throw new Error('Stop Lab before you restore a backup');
  }

  const { restore } = await import('./backups/service');

  const saved = await restore(backupFolder(), name);

  console.log(
    saved.damaged
      ? `Restored ${name}. The chats that were there are damaged, so they can’t be restored. Their files are in ${saved.name}`
      : `Restored ${name}. What was there before is in ${saved.name}`
  );
}

async function session() {
  const { terminalSession } = await import('./account/terminal-session');

  const { cookie, end } = await terminalSession();

  console.log(cookie);

  try {
    await Bun.stdin.text();
  } finally {
    await end();
  }
}

const commands: Partial<Record<string, (argument?: string) => Promise<void>>> =
  { backup, link, restore: restoreBackup, session };

const [name = '', argument] = process.argv.slice(2);

const command = commands[name];

try {
  if (!command) {
    throw new Error(`There is no command ${name}`);
  }

  await command(argument);

  process.exit(0);
} catch (error) {
  console.error(
    `error: ${error instanceof Error ? error.message : String(error)}`
  );

  process.exit(1);
}

import {
  appendFileSync,
  chownSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

const ACCOUNTS = ['/etc/passwd', '/etc/group'];

const FIRST_ID = 10_000;

export type Home = { createdAt: Date; id: number; path: string };

function forget({ id }: Home) {
  for (const path of ACCOUNTS) {
    const others = readFileSync(path, 'utf8')
      .split('\n')
      .filter((line) => !line.startsWith(`lab${id}:`));

    writeFileSync(path, others.join('\n'));
  }
}

export function openHomes(root: string, separate: boolean) {
  const look = (name: string): Home | undefined => {
    const path = join(root, name);

    const found = statSync(path, { throwIfNoEntry: false });

    return found?.isDirectory()
      ? { createdAt: found.birthtime, id: found.uid, path }
      : undefined;
  };

  const highest = { id: FIRST_ID - 1 };

  const register = ({ id, path }: Home) => {
    if (!separate) {
      return;
    }

    const user = `lab${id}:x:${id}:`;

    if (!readFileSync('/etc/passwd', 'utf8').includes(user)) {
      appendFileSync('/etc/passwd', `${user}${id}::${path}:/bin/bash\n`);
      appendFileSync('/etc/group', `${user}\n`);
    }
  };

  const all = () =>
    readdirSync(root).flatMap((name) => {
      const home = look(name);

      return home && (!separate || home.id >= FIRST_ID) ? [home] : [];
    });

  const create = (name: string) => {
    highest.id = Math.max(highest.id, ...all().map((home) => home.id)) + 1;

    const { id } = highest;

    const path = join(root, name);

    mkdirSync(path, { mode: 0o700 });

    if (separate) {
      chownSync(path, id, id);
    }

    return look(name);
  };

  all().forEach(register);

  return {
    find: look,
    open: (name: string) => {
      const home = look(name) ?? create(name);

      if (!home) {
        throw new Error(`Unable to create ${name}`);
      }

      register(home);

      return home;
    },
    remove: (home: Home) => {
      rmSync(home.path, { force: true, recursive: true });

      if (separate) {
        highest.id = Math.max(highest.id, home.id);
        forget(home);
      }
    },
  };
}

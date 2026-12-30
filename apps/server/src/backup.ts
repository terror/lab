import { backUp, backUpBeforeUpdate } from './backups/service';
import { env } from './env';

const folder = env.LAB_BACKUP_PATH;

const updating = process.argv[2] === 'before-update';

if (folder) {
  const name = await (updating ? backUpBeforeUpdate(folder) : backUp(folder));

  if (name) {
    console.log(`Saved the backup ${name}`);
  }
} else if (!updating) {
  throw new Error('Set `LAB_BACKUP_PATH` to the folder to keep backups in');
}

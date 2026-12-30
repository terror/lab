import { fail } from './backups/fail';
import { restore } from './backups/service';
import { env } from './env';

const [name] = process.argv.slice(2);

const folder = env.LAB_BACKUP_PATH;

if (!folder || !name) {
  fail(new Error('Set `LAB_BACKUP_PATH` and pass the name of a backup'));
}

const saved = await restore(folder, name).catch(fail);

console.log(`Restored ${name}. What was there before is in ${saved}`);

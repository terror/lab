import { startBackups } from './backups/service';
import { startRemovals } from './people/removal';
import { startNotifier } from './push/notifier';
import { startScheduler } from './schedules/scheduler';

export const jobs = [
  startBackups,
  startNotifier,
  startScheduler,
  startRemovals,
];

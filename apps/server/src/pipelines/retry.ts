import { serial } from '../core/records';
import { report } from '../core/report';

const FIRST_WAIT_MS = 1_000;

const LONGEST_WAIT_MS = 5 * 60 * 1_000;

const TRIES = 300;

export function retrying() {
  const queue = serial();

  const attempt = (task: () => Promise<void>, tries: number) => {
    queue.run(() =>
      task().catch((error: unknown) => {
        if (tries === TRIES) {
          throw error;
        }

        if (tries === 1) {
          report(error);
        }

        setTimeout(
          () => attempt(task, tries + 1),
          Math.min(FIRST_WAIT_MS * 2 ** (tries - 1), LONGEST_WAIT_MS)
        );
      })
    );
  };

  return {
    flush: queue.flush,
    run: (task: () => Promise<void>) => attempt(task, 1),
  };
}

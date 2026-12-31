import { harnessClosed } from '../core/harness';
import { report } from '../core/report';

type Outcome = 'finished' | 'left' | 'stopped';

export async function stoppable<T>(
  signal: AbortSignal | undefined,
  {
    follow,
    kill,
    release,
  }: {
    follow: (connection: AbortSignal) => Promise<T>;
    kill: () => Promise<unknown>;
    release: () => Promise<unknown>;
  }
) {
  const connection = new AbortController();

  let outcome: Promise<Outcome> = Promise.resolve('finished');

  const stop = async () => {
    outcome = harnessClosed().then((closed) => (closed ? 'left' : 'stopped'));

    if ((await outcome) === 'stopped') {
      await kill().catch(report);
    }

    connection.abort(signal?.reason);
  };

  signal?.addEventListener('abort', () => void stop(), {
    once: true,
    signal: connection.signal,
  });

  try {
    const result = await follow(connection.signal);

    signal?.throwIfAborted();

    return result;
  } finally {
    connection.abort();

    if ((await outcome) !== 'left') {
      await release();
    }
  }
}

import { disconnect, findLab, placeItem } from '@/lib/server';
import { assertNever } from '@lab/protocol/assert';
import type { LabPlace } from '@lab/protocol/extension';
import { Suspense, use, useState } from 'react';

import { Frame } from './frame';
import { StandalonePage } from './standalone-page';
import { Button } from './ui/button';

type Found =
  | { kind: 'failed'; message: string }
  | { kind: 'found'; start: LabPlace | null };

async function find(server: string): Promise<Found> {
  try {
    const [start] = await Promise.all([placeItem.getValue(), findLab(server)]);

    return { kind: 'found', start };
  } catch (error) {
    return {
      kind: 'failed',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

function Opened({
  finding,
  onRetry,
  server,
}: {
  finding: Promise<Found>;
  onRetry: () => void;
  server: string;
}) {
  const found = use(finding);

  switch (found.kind) {
    case 'failed':
      return (
        <StandalonePage>
          <p className='text-sm text-destructive' role='alert'>
            {found.message}
          </p>
          <div className='flex w-full flex-col gap-3'>
            <Button onClick={onRetry} size='large'>
              Retry
            </Button>
            <Button
              onClick={() => void disconnect()}
              size='large'
              variant='ghost'
            >
              Use another Lab
            </Button>
          </div>
        </StandalonePage>
      );
    case 'found':
      return <Frame server={server} start={found.start} />;
    default:
      return assertNever(found);
  }
}

export function Lab({ server }: { server: string }) {
  const [finding, setFinding] = useState(() => find(server));

  return (
    <Suspense>
      <Opened
        finding={finding}
        onRetry={() => setFinding(find(server))}
        server={server}
      />
    </Suspense>
  );
}

import { connectedServer, onServerChange } from '@/lib/server';
import { Suspense, use, useEffect, useState } from 'react';

import { Connect } from './connect';
import { Lab } from './lab';

function Connected({ finding }: { finding: Promise<string | undefined> }) {
  const server = use(finding);

  return server === undefined ? (
    <Connect />
  ) : (
    <Lab key={server} server={server} />
  );
}

export function Panel() {
  const [finding, setFinding] = useState(connectedServer);

  useEffect(() => onServerChange(() => setFinding(connectedServer())), []);

  return (
    <Suspense>
      <Connected finding={finding} />
    </Suspense>
  );
}

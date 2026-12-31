import { Button } from '@/components/ui/button';
import {
  type Connector,
  authorizeUrl,
  reconnectConnector,
  useConnectorsUpdate,
} from '@/lib/data/connectors';
import { inPanel } from '@/lib/extension/panel';
import { assertNever } from '@lab/protocol/assert';
import { useState } from 'react';

import { KeyDialog } from './connector-key';

export function Remedy({
  className,
  connector,
}: {
  className?: string;
  connector: Connector;
}) {
  const reconnect = useConnectorsUpdate(reconnectConnector);

  const [changingKey, setChangingKey] = useState(false);

  switch (connector.state.kind) {
    case 'connected':
    case 'connecting':
    case 'off':
      return null;
    case 'error':
      return (
        <Button
          className={className}
          disabled={reconnect.isPending}
          onClick={() => reconnect.mutate(connector.id)}
          size='sm'
          variant='outline'
        >
          Reconnect
        </Button>
      );
    case 'unauthorized':
      return connector.hasKey ? (
        <>
          <Button
            className={className}
            onClick={() => setChangingKey(true)}
            size='sm'
            variant='outline'
          >
            Change API key
          </Button>
          <KeyDialog
            connector={connector}
            onOpenChange={setChangingKey}
            open={changingKey}
          />
        </>
      ) : (
        <Button asChild className={className} size='sm' variant='outline'>
          <a
            href={authorizeUrl(connector.id)}
            target={inPanel() ? '_blank' : undefined}
          >
            Sign in
          </a>
        </Button>
      );
    default:
      return assertNever(connector.state);
  }
}

import { Switch } from '@/components/ui/switch';
import {
  type Connector,
  setConnectorEnabled,
  useConnectorsUpdate,
} from '@/lib/data/connectors';

export function ConnectorSwitch({ connector }: { connector: Connector }) {
  const toggle = useConnectorsUpdate(setConnectorEnabled);

  return (
    <Switch
      aria-label={`Use ${connector.name}`}
      checked={connector.enabled}
      disabled={toggle.isPending}
      onCheckedChange={(enabled) =>
        toggle.mutate({ enabled, id: connector.id })
      }
    />
  );
}

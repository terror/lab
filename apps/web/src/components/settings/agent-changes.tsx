import { SettingRow } from '@/components/settings/setting-row';
import { Switch } from '@/components/ui/switch';

export function AgentChanges({
  checked,
  disabled,
  id,
  onCheckedChange,
}: {
  checked: boolean;
  disabled: boolean;
  id: string;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <SettingRow
      control={
        <Switch
          checked={checked}
          disabled={disabled}
          id={id}
          onCheckedChange={onCheckedChange}
        />
      }
      description='Start its own chats with Lab, at your cost. Approvals in them stay with you.'
      htmlFor={id}
      label='Can also make changes'
    />
  );
}

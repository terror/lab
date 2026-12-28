import type { Presence } from '@/lib/data/presence';

const labels = { away: 'Away', offline: 'Offline', online: 'Online' };

export function PresenceLabel({ presence }: { presence?: Presence }) {
  return (
    presence && (
      <span className='shrink-0 text-xs font-normal text-muted-foreground'>
        {labels[presence]}
      </span>
    )
  );
}

import { cn } from '@/lib/utils';

import { Avatar, AvatarFallback, AvatarImage } from './avatar';
import { Dot } from './dot';

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

const presenceTones = {
  away: 'away',
  offline: 'off',
  online: 'online',
} as const;

export function UserAvatar({
  className,
  presence,
  tone,
  user,
}: {
  className?: string;
  presence?: keyof typeof presenceTones;
  tone?: string;
  user: { image?: string | null; name: string };
}) {
  const letters = initials(user.name);

  return (
    <Avatar className={cn('bg-background', className)}>
      {user.image && (
        <AvatarImage alt='' referrerPolicy='no-referrer' src={user.image} />
      )}
      <AvatarFallback className={cn(tone && 'font-medium', tone)}>
        {tone ? letters.charAt(0) : letters}
      </AvatarFallback>
      {presence && (
        <Dot
          className={cn(
            'absolute right-0 bottom-0 z-1 ring-2 ring-background',
            presence === 'offline' && 'bg-background'
          )}
          tone={presenceTones[presence]}
        />
      )}
    </Avatar>
  );
}

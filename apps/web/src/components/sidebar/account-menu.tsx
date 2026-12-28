import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Dot } from '@/components/ui/dot';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { type User, signOut } from '@/lib/data/auth';
import type { Presence } from '@/lib/data/presence';
import { cn } from '@/lib/utils';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ChevronsUpDown, LogOut, Settings } from 'lucide-react';
import type { ComponentProps } from 'react';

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
  presence?: Presence;
  tone?: string;
  user: Pick<User, 'image' | 'name'>;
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

function Identity({ user }: { user: User }) {
  return (
    <div className='min-w-0 flex-1 text-left'>
      <p className='truncate text-sm font-medium'>{user.name}</p>
      <p className='truncate text-xs text-muted-foreground'>{user.email}</p>
    </div>
  );
}

function AccountTrigger({
  compact,
  user,
  ...props
}: ComponentProps<'button'> & { compact: boolean; user: User }) {
  if (compact) {
    return (
      <button
        aria-label='Account'
        className='rounded-full'
        title={user.name}
        type='button'
        {...props}
      >
        <UserAvatar className='size-8' user={user} />
      </button>
    );
  }

  return (
    <button
      className='flex w-full items-center gap-3 rounded-lg p-2 focus-ring-inset transition-colors hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent'
      type='button'
      {...props}
    >
      <UserAvatar className='size-8' user={user} />
      <Identity user={user} />
      <ChevronsUpDown
        aria-hidden='true'
        className='size-4 shrink-0 text-muted-foreground'
      />
    </button>
  );
}

export function AccountMenu({
  compact = false,
  user,
}: {
  compact?: boolean;
  user: User;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const leave = useMutation({ mutationFn: () => signOut(queryClient) });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <AccountTrigger compact={compact} user={user} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={compact ? 'end' : 'start'}
        className='w-(--radix-dropdown-menu-trigger-width) min-w-56'
        side={compact ? 'right' : 'top'}
      >
        <DropdownMenuItem onSelect={() => void navigate({ to: '/settings' })}>
          <Settings aria-hidden='true' />
          Settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={leave.isPending}
          onSelect={() => leave.mutate()}
        >
          <LogOut aria-hidden='true' />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

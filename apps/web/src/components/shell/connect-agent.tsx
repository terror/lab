import { AgentChanges } from '@/components/settings/agent-changes';
import { PageLoadError } from '@/components/shell/page-load-error';
import { Button } from '@/components/ui/button';
import { answerRequest, requesterQueryOptions } from '@/lib/data/agents';
import { useSignOut, useUser } from '@/lib/data/auth';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { StandalonePage } from './standalone-page';

export function ConnectAgent({ request }: { request: string }) {
  const { email } = useUser();
  const [changes, setChanges] = useState(false);
  const requester = useQuery(requesterQueryOptions(request));

  const answer = useMutation({
    mutationFn: (accept: boolean) =>
      answerRequest(request, { accept, changes }),
    onSuccess: (url) => window.location.assign(url),
  });

  const leave = useSignOut();

  if (requester.isPending) {
    return null;
  }

  if (requester.isLoadingError) {
    return <PageLoadError onRetry={() => requester.refetch()} />;
  }

  const name = requester.data;

  const pending = answer.isPending || answer.isSuccess || leave.isPending;

  return (
    <StandalonePage>
      <div className='flex w-full flex-col gap-2'>
        <h1 className='line-clamp-3 text-xl font-semibold tracking-tight wrap-anywhere'>
          Connect {name} to Lab?
        </h1>
        <p className='text-sm text-balance text-muted-foreground'>
          It can read your chats and their traces. Only connect an agent you
          just asked to sign in.
        </p>
        <p className='truncate text-sm text-muted-foreground'>{email}</p>
      </div>
      <ul className='w-full text-left'>
        <AgentChanges
          checked={changes}
          disabled={pending}
          id='changes'
          onCheckedChange={setChanges}
        />
      </ul>
      <div className='flex w-full flex-col gap-3'>
        <Button
          className='h-11 w-full rounded-xl'
          disabled={pending}
          onClick={() => answer.mutate(true)}
        >
          Connect
        </Button>
        <Button
          disabled={pending}
          onClick={() => answer.mutate(false)}
          variant='ghost'
        >
          Cancel
        </Button>
        <Button
          disabled={pending}
          onClick={() => leave.mutate()}
          variant='ghost'
        >
          Use another account
        </Button>
      </div>
    </StandalonePage>
  );
}

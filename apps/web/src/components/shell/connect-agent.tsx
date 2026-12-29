import { AgentChanges } from '@/components/settings/agent-changes';
import { LabMark } from '@/components/shared/lab-mark';
import { PageLoadError } from '@/components/shell/page-load-error';
import { Button } from '@/components/ui/button';
import { answerRequest, requesterQueryOptions } from '@/lib/data/agents';
import { signOut, useUser } from '@/lib/data/auth';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

export function ConnectAgent({ request }: { request: string }) {
  const { email } = useUser();
  const queryClient = useQueryClient();
  const [changes, setChanges] = useState(false);
  const requester = useQuery(requesterQueryOptions(request));

  const answer = useMutation({
    mutationFn: (accept: boolean) =>
      answerRequest(request, { accept, changes }),
    onSuccess: (url) => window.location.assign(url),
  });

  const leave = useMutation({ mutationFn: () => signOut(queryClient) });

  if (requester.isPending) {
    return null;
  }

  if (requester.isLoadingError) {
    return <PageLoadError onRetry={() => requester.refetch()} />;
  }

  const name = requester.data;

  const pending = answer.isPending || answer.isSuccess || leave.isPending;

  return (
    <main className='flex min-h-svh items-center justify-center bg-background p-6'>
      <div className='flex w-full max-w-sm animate-in flex-col items-center gap-8 px-8 py-10 text-center duration-story fade-in slide-in-from-bottom-2'>
        <LabMark className='size-12' />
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
      </div>
    </main>
  );
}

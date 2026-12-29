import { Answered } from '@/components/asks/answered';
import { NeedsYou } from '@/components/asks/needs-you';
import { Button } from '@/components/ui/button';
import { useAnswer } from '@/lib/data/chat-requests';
import { currentPosition } from '@/lib/position';
import { LOCATION_QUESTION } from '@lab/protocol/alerts';
import { DENIED } from '@lab/protocol/details';
import { useMutation } from '@tanstack/react-query';
import { MapPin, X } from 'lucide-react';

function Outcome({ answer }: { answer: string }) {
  const Icon = answer === DENIED ? X : MapPin;

  return (
    <>
      <Icon aria-hidden='true' className='size-4 shrink-0' />
      <span className='truncate'>
        {answer === DENIED ? 'Not shared' : answer}
      </span>
    </>
  );
}

export function LocationCard({
  active,
  answer,
  callId,
  conversationId,
}: {
  active: boolean;
  answer: string | undefined;
  callId: string;
  conversationId: number | undefined;
}) {
  const send = useAnswer(conversationId, callId);

  const share = useMutation({
    mutationFn: async () =>
      send.mutateAsync(JSON.stringify(await currentPosition())),
  });

  const declined = send.isSuccess && send.variables === DENIED;

  const shared = share.isSuccess ? 'Shared' : undefined;

  const outcome = answer ?? (declined ? DENIED : shared);

  const locked =
    !active ||
    outcome !== undefined ||
    share.isPending ||
    send.isPending ||
    conversationId === undefined;

  return (
    <Answered
      answer={outcome === undefined ? undefined : <Outcome answer={outcome} />}
      prompt='Location'
    >
      <NeedsYou active={active} title={LOCATION_QUESTION}>
        <p className='text-sm text-muted-foreground'>
          Lab looks up places around you with Geoapify and keeps your location
          in this chat. You can type an address instead.
        </p>
        <div className='flex gap-2'>
          <Button
            disabled={locked}
            onClick={() => share.mutate()}
            size='sm'
            variant='outline'
          >
            {share.isPending ? 'Finding you…' : 'Share location'}
          </Button>
          <Button
            disabled={locked}
            onClick={() => send.mutate(DENIED)}
            size='sm'
            variant='outline'
          >
            Not now
          </Button>
        </div>
      </NeedsYou>
    </Answered>
  );
}

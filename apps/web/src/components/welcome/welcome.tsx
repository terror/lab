import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/ui/user-avatar';
import { describeSignInError } from '@/lib/data/connectors';
import {
  inviterQueryOptions,
  leaveWelcome,
  useWelcomedElsewhere,
  welcomeSearchSchema,
} from '@/lib/data/welcome';
import { useDocumentTitle } from '@/lib/feel/title';
import { useAddressError } from '@/lib/location';
import { cn } from '@/lib/utils';
import { firstName } from '@lab/protocol/mentions';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Navigate,
  useNavigate,
  useRouterState,
  useSearch,
} from '@tanstack/react-router';
import { Hand, Lock, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Example, type ExampleId, examples } from './examples';
import { Services } from './services';
import { Continue, Shell, Step } from './shell';

function Inviter() {
  const { data } = useQuery(inviterQueryOptions);

  const inviter = data?.inviter;

  if (!inviter) {
    return null;
  }

  return (
    <p className='flex min-w-0 items-center gap-2 text-sm text-muted-foreground'>
      <span aria-hidden='true'>
        <UserAvatar
          className='size-6 *:data-[slot=avatar-fallback]:text-xs'
          user={inviter}
        />
      </span>
      <span className='truncate'>{firstName(inviter.name)} invited you</span>
    </p>
  );
}

const ids = Object.keys(examples) as ExampleId[];

function Tour({ onContinue }: { onContinue: () => void }) {
  const [shown, setShown] = useState<ExampleId>('find');

  return (
    <Step
      above={<Inviter />}
      actions={<Continue onClick={onContinue} />}
      lead='Give Lab a task in plain words. Here are four things to try it on.'
      note='Your chats are private until you share them. Lab can be wrong, so check what matters.'
      panel={<Example id={shown} />}
      title='Welcome to Lab'
    >
      <fieldset
        aria-label='What Lab can do'
        className='-mx-3.5 grid min-w-0 grid-cols-2 gap-1.5 lg:flex lg:flex-col lg:gap-1'
      >
        {ids.map((id) => {
          const { caption, icon: Icon, title } = examples[id];

          return (
            <Button
              key={id}
              aria-pressed={shown === id}
              className={cn(
                'h-auto min-h-11 justify-start gap-2 rounded-card py-2 text-left whitespace-normal lg:min-h-15 lg:items-start lg:gap-3.5 lg:px-3.5 lg:py-2',
                shown === id && 'bg-muted'
              )}
              onClick={() => setShown(id)}
              variant='ghost'
            >
              <Icon aria-hidden='true' className='size-5 shrink-0' />
              <span className='flex min-w-0 flex-col gap-0.5'>
                <span className='text-sm/4.5 font-medium lg:text-sm'>
                  {title}
                </span>
                <span className='text-xs/4.5 font-normal text-muted-foreground max-lg:hidden'>
                  {caption}
                </span>
              </span>
            </Button>
          );
        })}
      </fieldset>
    </Step>
  );
}

const facts = [
  {
    icon: Hand,
    text: 'It checks with you before using one, until you tell it not to.',
    title: 'Lab asks first',
  },
  {
    icon: Lock,
    text: 'If you share a chat, people see what Lab looked up in it.',
    title: 'Only you can use them',
  },
  {
    icon: Undo2,
    text: 'Turn one off or delete it in Settings → Connectors.',
    title: 'Easy to undo',
  },
];

function Connect({
  leaving,
  onBack,
  onContinue,
}: {
  leaving: boolean;
  onBack: () => void;
  onContinue: () => void;
}) {
  return (
    <Step
      actions={
        <>
          <Continue leaving={leaving} onClick={onContinue} />
          <Button
            className='h-12 px-3.5 lg:h-11'
            onClick={onBack}
            variant='quiet'
          >
            Back
          </Button>
        </>
      }
      lead='Let Lab work with your mail, tasks, and notes. This is optional, and you can do it later.'
      panel={<Services />}
      panelFirst
      title='Connect what you use'
    >
      <ul className='mt-0.5 flex flex-col gap-3.5 lg:mt-2 lg:gap-4.5'>
        {facts.map(({ icon: Icon, text, title }) => (
          <li key={title} className='flex gap-3.5'>
            <Icon aria-hidden='true' className='mt-px size-5 shrink-0' />
            <div className='flex flex-col gap-0.5'>
              <span className='text-sm font-medium'>{title}</span>
              <span className='text-sm text-muted-foreground'>{text}</span>
            </div>
          </li>
        ))}
      </ul>
    </Step>
  );
}

export function Welcome() {
  useDocumentTitle('Welcome');
  useAddressError(describeSignInError);

  const { step } = welcomeSearchSchema.parse(useSearch({ strict: false }));
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const elsewhere = useWelcomedElsewhere();

  const leaving = useRouterState({
    select: ({ isLoading, location }) => isLoading && location.pathname === '/',
  });

  const connecting = step === 'connect';

  useEffect(() => {
    const leave = () => void leaveWelcome(queryClient);

    window.addEventListener('pagehide', leave);

    return () => window.removeEventListener('pagehide', leave);
  }, [queryClient]);

  const goHome = () => void navigate({ replace: true, to: '/' });

  const goTo = (next: typeof step) =>
    void navigate({ search: { step: next }, to: '/welcome' });

  if (elsewhere) {
    return <Navigate replace to='/' />;
  }

  return (
    <Shell
      filled={connecting ? ['blue', 'yellow'] : ['blue']}
      label={connecting ? 'step 2 of 2' : 'step 1 of 2'}
      leaving={leaving}
      onSkip={goHome}
    >
      {connecting ? (
        <Connect
          leaving={leaving}
          onBack={() => goTo(undefined)}
          onContinue={goHome}
        />
      ) : (
        <Tour
          onContinue={() => {
            void leaveWelcome(queryClient);
            goTo('connect');
          }}
        />
      )}
    </Shell>
  );
}

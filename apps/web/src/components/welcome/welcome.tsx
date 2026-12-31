import { Button } from '@/components/ui/button';
import type { MarkShape } from '@/components/ui/step-mark';
import { UserAvatar } from '@/components/ui/user-avatar';
import { describeSignInError } from '@/lib/data/connectors';
import { profileQueryOptions } from '@/lib/data/profile';
import { providersQueryOptions } from '@/lib/data/providers';
import {
  inviterQueryOptions,
  leaveWelcome,
  useWelcome,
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
import { type ReactNode, useEffect, useState } from 'react';

import { Example, type ExampleId, examples } from './examples';
import { Invite } from './invite';
import { Services } from './services';
import { Setup } from './setup';
import { Continue, Facts, Shell, Step } from './shell';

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
          <Continue disabled={leaving} onClick={onContinue} />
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
      <Facts facts={facts} />
    </Step>
  );
}

type Shown = 'connect' | 'invite' | 'setup' | 'tour';

function useShown(): Shown {
  const { step = 'tour' } = welcomeSearchSchema.parse(
    useSearch({ strict: false })
  );

  const { data } = useQuery(profileQueryOptions);
  const starting = useWelcome() === 'setup';

  const admin = data?.admin ?? starting;

  return admin || step === 'connect' ? step : 'tour';
}

const marks: Record<Shown, { filled: readonly MarkShape[]; label: string }> = {
  connect: { filled: ['blue', 'yellow'], label: 'step 2 of 2' },
  invite: { filled: ['blue', 'yellow', 'coral'], label: 'invite people' },
  setup: { filled: ['blue'], label: 'setup' },
  tour: { filled: ['blue'], label: 'step 1 of 2' },
};

export function Welcome() {
  useDocumentTitle('Welcome');
  useAddressError(describeSignInError);

  const shown = useShown();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const elsewhere = useWelcomedElsewhere();
  const [editing, setEditing] = useState<string>();

  const leaving = useRouterState({
    select: ({ isLoading, location }) => isLoading && location.pathname === '/',
  });

  const providers = useQuery({
    ...providersQueryOptions,
    enabled: shown === 'setup',
  });

  const ready =
    providers.data?.some(
      ({ configured, kind }) => configured && kind === 'model'
    ) === true;

  useEffect(() => {
    const leave = () => void leaveWelcome(queryClient);

    window.addEventListener('pagehide', leave);

    return () => window.removeEventListener('pagehide', leave);
  }, [queryClient]);

  const goHome = () => void navigate({ replace: true, to: '/' });

  const goTo = (step?: 'connect') => {
    void leaveWelcome(queryClient);
    void navigate({ search: { step }, to: '/welcome' });
  };

  if (elsewhere && !(shown === 'setup' && editing)) {
    return <Navigate replace to='/' />;
  }

  const steps: Record<Shown, ReactNode> = {
    connect: (
      <Connect leaving={leaving} onBack={() => goTo()} onContinue={goHome} />
    ),
    invite: <Invite leaving={leaving} onContinue={goHome} />,
    setup: (
      <Setup
        editing={editing}
        onContinue={() => goTo()}
        onEdit={setEditing}
        ready={ready}
      />
    ),
    tour: <Tour onContinue={() => goTo('connect')} />,
  };

  const { filled, label } = marks[shown];

  return (
    <Shell
      filled={shown === 'setup' && !ready ? [] : filled}
      label={label}
      leaving={leaving}
      onSkip={shown === 'setup' ? () => goTo() : goHome}
    >
      {steps[shown]}
    </Shell>
  );
}

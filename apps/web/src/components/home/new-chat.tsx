import { ComposerDock } from '@/components/composer/composer-dock';
import { ComposerDrop } from '@/components/composer/composer-drop';
import { StartComposer } from '@/components/composer/start-composer';
import { HomeBoard } from '@/components/home/home-board';
import { HomeMark } from '@/components/home/home-mark';
import { Samples } from '@/components/shared/samples';
import { ArrivingWords } from '@/components/ui/arriving-words';
import { HomeFrame } from '@/components/ui/home-frame';
import { IconButton } from '@/components/ui/icon-button';
import { clearAttachments } from '@/lib/data/attachments';
import {
  focusNewChat,
  useBlank,
  useSampleSupport,
} from '@/lib/data/capabilities';
import { connectorsQueryOptions } from '@/lib/data/connectors';
import { clearDraft, keepDraftInMemory, useDraft } from '@/lib/data/drafts';
import { useHomeApps } from '@/lib/data/home-apps';
import { peopleQueryOptions } from '@/lib/data/people';
import { usePreference } from '@/lib/data/preferences';
import { useAdmin } from '@/lib/data/profile';
import { homeSamples, welcomeSamples } from '@/lib/data/samples';
import { useWorkspacePeople } from '@/lib/data/sharing';
import { startChatKey } from '@/lib/data/start-chat';
import { useWelcome } from '@/lib/data/welcome';
import { useMoment } from '@/lib/feel/moment';
import { greetingFor } from '@/lib/feel/voice';
import { focusBlank } from '@/lib/focus';
import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import type { Scene } from '@/scenes/scene';
import { SceneLayer } from '@/scenes/scene-layer';
import { sceneFor } from '@/scenes/scenes';
import { TEMPORARY_HOURS } from '@lab/protocol/lengths';
import { useIsMutating, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useRouter } from '@tanstack/react-router';
import { MessageCircleDashed } from 'lucide-react';
import {
  type Ref,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';

const names = new Intl.ListFormat('en-US');

const headings = { shared: 'New shared chat', temporary: 'Temporary chat' };

function Followers({ people }: { people: string[] }) {
  const workspace = useWorkspacePeople();

  const chosen = (workspace.data?.people ?? []).filter(({ id }) =>
    people.includes(id)
  );

  if (chosen.length === 0) {
    return null;
  }

  return (
    <p className='max-w-md text-sm text-balance text-muted-foreground'>
      {names.format(chosen.map(({ name }) => name))} can read and write in this
      chat. Lab answers when someone writes @Lab, and won’t use your memories,
      files, or connectors in it.
    </p>
  );
}

function TemporaryComposer({
  inputRef,
}: {
  inputRef: Ref<HTMLTextAreaElement>;
}) {
  useEffect(() => {
    keepDraftInMemory('temporary');

    return () => {
      clearDraft('temporary');
      clearAttachments('temporary');
    };
  }, []);

  return <StartComposer draft='temporary' inputRef={inputRef} temporary />;
}

function TemporarySwitch({ on }: { on: boolean }) {
  const navigate = useNavigate();

  return (
    <IconButton
      aria-pressed={on}
      className={cn(
        'absolute top-2 right-3 z-10',
        on && 'bg-muted text-foreground'
      )}
      label='Temporary chat'
      onClick={() =>
        void navigate({ search: on ? {} : { temporary: true }, to: '/' })
      }
      tip={on ? 'Back to an ordinary chat' : 'Temporary chat'}
    >
      <MessageCircleDashed aria-hidden='true' />
    </IconButton>
  );
}

function Backdrop({
  day,
  scene,
  sending,
}: {
  day: Date;
  scene: Scene;
  sending: boolean;
}) {
  const [draft] = useDraft('new');

  return <SceneLayer day={day} draft={draft} scene={scene} sending={sending} />;
}

function NextStep({
  before,
  link,
  step,
}: {
  before: string;
  link: string;
  step: 'connect' | 'invite';
}) {
  return (
    <p>
      {before}{' '}
      <Link
        className='font-medium text-foreground underline underline-offset-3'
        search={{ step }}
        to='/welcome'
      >
        {link}
      </Link>
      .
    </p>
  );
}

function useAlone(enabled: boolean) {
  const admin = useAdmin();

  const { data } = useQuery({
    ...peopleQueryOptions,
    enabled: enabled && admin,
  });

  return (
    enabled && admin && data?.people.length === 1 && data.invites.length === 0
  );
}

function useHomeSamples(enabled: boolean) {
  const { data: support } = useSampleSupport(enabled);

  const fresh = enabled && support?.fresh === true;

  const welcomed = useWelcome() === 'seen';

  const alone = useAlone(fresh && welcomed);

  const connectors = useQuery({
    ...connectorsQueryOptions,
    enabled: fresh && welcomed,
  });

  if (!fresh || (connectors.isLoading && connectors.failureCount === 0)) {
    return undefined;
  }

  const added = connectors.data?.connectors;

  return {
    alone,
    samples: welcomed
      ? welcomeSamples(added ?? [])
      : homeSamples(support.ready),
    unconnected:
      welcomed && added?.every(({ state }) => state.kind === 'unauthorized'),
  };
}

export function NewChat({
  people,
  temporary,
  user,
}: {
  people?: string[];
  temporary?: true;
  user: { id: string };
}) {
  const router = useRouter();
  const [landed] = useState(() => !router.state.resolvedLocation);
  const first = useMoment('home.arrive').on && landed;
  const [choice] = usePreference('scene');
  const [day] = useState(() => new Date());
  const chosen = sceneFor(choice, day);
  const ordinary = !people && !temporary;
  const scene = ordinary ? chosen : undefined;
  const greeting = ordinary
    ? greetingFor(`${user.id}:${day.toDateString()}`)
    : headings[people ? 'shared' : 'temporary'];
  const input = useRef<HTMLTextAreaElement>(null);
  const starting = useIsMutating({ mutationKey: startChatKey }) > 0;
  const offered = useHomeSamples(ordinary);
  const home = useHomeApps(ordinary);
  const apps = home.data?.apps ?? [];
  const board = apps.length > 0 && <HomeBoard apps={apps} leaving={starting} />;

  const samples = !home.isPending && offered && (
    <Samples
      draft='new'
      leaving={starting}
      onPick={focusNewChat}
      samples={offered.samples}
    >
      {(offered.unconnected || offered.alone) && (
        <div className='flex flex-col gap-1 pt-4 text-center text-xs/4.5 text-muted-foreground'>
          {offered.unconnected && (
            <NextStep
              before='To use your mail, tasks, or notes,'
              link='add a connector'
              step='connect'
            />
          )}
          {offered.alone && (
            <NextStep
              before='To use Lab together,'
              link='invite your household'
              step='invite'
            />
          )}
        </div>
      )}
    </Samples>
  );

  const touch = useMediaQuery('(pointer: coarse)');

  const onArrive = useEffectEvent(() => {
    if (people || !touch) {
      focusBlank(input.current);
    }
  });

  useEffect(() => onArrive(), []);

  useEffect(() => {
    const onKeyDown = ({ altKey, ctrlKey, key, metaKey }: KeyboardEvent) => {
      const typed = /^\S$/u.test(key) && !altKey && !ctrlKey && !metaKey;

      if (typed && document.activeElement === document.body) {
        focusBlank(input.current);
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useBlank(useCallback(() => focusBlank(input.current), []));

  return (
    <ComposerDrop>
      {!people && <TemporarySwitch on={temporary === true} />}
      {scene && <Backdrop day={day} scene={scene} sending={starting} />}
      <HomeFrame
        above={
          <div
            className={cn(
              'flex flex-col items-center gap-4',
              first &&
                'animate-in duration-story fade-in slide-in-from-bottom-2'
            )}
          >
            <div
              className={cn(
                starting &&
                  'opacity-0 transition duration-fast ease-in motion-safe:-translate-y-14 motion-safe:duration-story'
              )}
            >
              <HomeMark
                assemble={first}
                picked={choice !== 'auto'}
                scene={chosen}
                sending={starting}
              />
            </div>
            <div
              className={cn(
                'flex flex-col items-center gap-4',
                starting &&
                  'opacity-0 transition duration-fast ease-in motion-safe:-translate-y-2'
              )}
            >
              <h1 className='text-3xl font-semibold tracking-tight text-balance sm:text-4xl'>
                {first ? <ArrivingWords text={greeting} /> : greeting}
              </h1>
              {people && <Followers people={people} />}
              {temporary && (
                <p className='max-w-md text-sm text-balance text-muted-foreground'>
                  This chat stays out of your chats, search, and memory, and is
                  deleted {TEMPORARY_HOURS} hours after its last message. Lab
                  won’t use your memories, instructions, files, or connectors in
                  it.
                </p>
              )}
            </div>
          </div>
        }
        below={ordinary && (board || samples)}
        overScene={scene !== undefined}
      >
        <ComposerDock arriving={starting} place='home'>
          {people && (
            <StartComposer draft='shared' inputRef={input} people={people} />
          )}
          {temporary && <TemporaryComposer inputRef={input} />}
          {ordinary && (
            <StartComposer background draft='new' inputRef={input} />
          )}
        </ComposerDock>
      </HomeFrame>
    </ComposerDrop>
  );
}

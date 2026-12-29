import { ComposerDock } from '@/components/composer/composer-dock';
import { ComposerDrop } from '@/components/composer/composer-drop';
import {
  SharedStartComposer,
  StartComposer,
} from '@/components/composer/start-composer';
import { HomeBoard } from '@/components/home/home-board';
import { HomeMark } from '@/components/home/home-mark';
import { Samples } from '@/components/shared/samples';
import { HomeFrame } from '@/components/ui/home-frame';
import {
  focusNewChat,
  useBlank,
  useSampleSupport,
} from '@/lib/data/capabilities';
import { useDraft } from '@/lib/data/drafts';
import { useHomeApps } from '@/lib/data/home-apps';
import { usePreference } from '@/lib/data/preferences';
import { homeSamples } from '@/lib/data/samples';
import { useWorkspacePeople } from '@/lib/data/sharing';
import { startChatKey } from '@/lib/data/start-chat';
import { useMoment } from '@/lib/feel/moment';
import { stagger } from '@/lib/feel/motion';
import { greetingFor } from '@/lib/feel/voice';
import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import type { Scene } from '@/scenes/scene';
import { SceneLayer } from '@/scenes/scene-layer';
import { sceneFor } from '@/scenes/scenes';
import { useIsMutating } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import {
  Fragment,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';

function select(input: HTMLTextAreaElement | null) {
  const text = input?.value ?? '';
  const at = text.indexOf('…');
  const [start, end] = at === -1 ? [text.length, text.length] : [at, at + 1];

  input?.focus();
  input?.setSelectionRange(start, end);
}

function Words({ text }: { text: string }) {
  return text.split(' ').map((word, index) => (
    <Fragment key={index}>
      {index > 0 && ' '}
      <span
        className='motion-safe:animate-word-in'
        style={{ animationDelay: `${Math.min(index, 5) * stagger}s` }}
      >
        {word}
      </span>
    </Fragment>
  ));
}

const names = new Intl.ListFormat('en-US');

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

export function NewChat({
  people,
  user,
}: {
  people?: string[];
  user: { id: string };
}) {
  const router = useRouter();
  const [landed] = useState(() => !router.state.resolvedLocation);
  const first = useMoment('home.arrive').on && landed;
  const voiced = useMoment('home.prompt').on;
  const staged = useMoment('home.scene').on && !people;
  const [choice] = usePreference('scene');
  const [day] = useState(() => new Date());
  const chosen = sceneFor(choice, day);
  const scene = staged ? chosen : undefined;
  const greeting = people
    ? 'New shared chat'
    : greetingFor(`${user.id}:${day.toDateString()}`);
  const fade = first && voiced;
  const input = useRef<HTMLTextAreaElement>(null);
  const starting = useIsMutating({ mutationKey: startChatKey }) > 0;
  const { data: support } = useSampleSupport(!people);
  const apps = useHomeApps(!people).data?.apps ?? [];

  const touch = useMediaQuery('(pointer: coarse)');

  const onArrive = useEffectEvent(() => {
    if (people || !touch) {
      select(input.current);
    }
  });

  useEffect(() => onArrive(), []);

  useEffect(() => {
    const onKeyDown = ({ altKey, ctrlKey, key, metaKey }: KeyboardEvent) => {
      const typed = /^\S$/u.test(key) && !altKey && !ctrlKey && !metaKey;

      if (typed && document.activeElement === document.body) {
        select(input.current);
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useBlank(useCallback(() => select(input.current), []));

  return (
    <ComposerDrop>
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
                assemble={fade}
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
                {fade ? <Words text={greeting} /> : greeting}
              </h1>
              {people && <Followers people={people} />}
            </div>
          </div>
        }
        below={
          !people &&
          (apps.length > 0 || support?.fresh) && (
            <div className='flex flex-col gap-5'>
              {apps.length > 0 && <HomeBoard apps={apps} leaving={starting} />}
              {support?.fresh && (
                <Samples
                  draft='new'
                  leaving={starting}
                  onPick={focusNewChat}
                  samples={homeSamples(support.ready)}
                />
              )}
            </div>
          )
        }
        overScene={scene !== undefined}
      >
        <ComposerDock arriving={starting} place='home'>
          {people ? (
            <SharedStartComposer inputRef={input} people={people} />
          ) : (
            <StartComposer background draft='new' inputRef={input} />
          )}
        </ComposerDock>
      </HomeFrame>
    </ComposerDrop>
  );
}

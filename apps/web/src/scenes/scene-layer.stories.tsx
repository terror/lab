import { Composer } from '@/components/composer/composer';
import { ComposerDrop } from '@/components/composer/composer-drop';
import { Samples } from '@/components/shared/samples';
import { Button } from '@/components/ui/button';
import { HomeFrame } from '@/components/ui/home-frame';
import { LiveMark } from '@/components/ui/live-mark';
import type { Attachment } from '@/lib/data/attachments';
import { useDraft } from '@/lib/data/drafts';
import { homeSamples } from '@/lib/data/samples';
import { clearStored, setStorageUser } from '@/lib/storage';
import { useEffect, useMemo, useState } from 'react';
import { fn } from 'storybook/test';

import preview from '../../.storybook/preview';
import { SceneLayer } from './scene-layer';
import { sceneFor, sceneOptions } from './scenes';

const SEND_MS = 600;

const samples = homeSamples({ images: true, web: true });

function Home({ day, name }: { day: Date | number; name: string }) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [draft, setDraft] = useDraft('new');
  const [sending, setSending] = useState(false);
  const date = useMemo(() => new Date(day), [day]);
  const scene = sceneFor(name, date);

  useEffect(() => {
    if (!sending) {
      return undefined;
    }

    const timer = window.setTimeout(() => setSending(false), SEND_MS);

    return () => window.clearTimeout(timer);
  }, [sending]);

  const send = () => setSending(true);

  return (
    <div className='flex h-screen flex-col bg-background text-foreground'>
      <ComposerDrop>
        {scene && (
          <SceneLayer
            day={date}
            draft={draft}
            scene={scene}
            sending={sending}
          />
        )}
        <HomeFrame
          above={
            <>
              <LiveMark className='size-10' state='idle' />
              <h1 className='text-3xl font-semibold tracking-tight text-balance sm:text-4xl'>
                What are we working on?
              </h1>
            </>
          }
          below={<Samples draft='new' onPick={fn()} samples={samples} />}
          overScene={scene !== undefined}
        >
          <Composer
            attachments={attachments}
            draft={draft}
            draftId='new'
            model={{
              id: 'claude-sonnet-5.5',
              provider: 'anthropic',
              thinkingLevel: 'medium',
            }}
            onAttachmentsChange={setAttachments}
            onDraftChange={setDraft}
            onModelChange={fn()}
            onSubmit={send}
          />
        </HomeFrame>
      </ComposerDrop>
      <div className='flex justify-center gap-2 border-t p-3'>
        <Button
          onClick={() => setDraft((current) => `${current}a`)}
          size='sm'
          variant='outline'
        >
          Cue typing
        </Button>
        <Button onClick={send} size='sm' variant='outline'>
          Cue sending
        </Button>
      </div>
    </div>
  );
}

const meta = preview.meta({
  component: Home,
  argTypes: {
    day: { control: 'date' },
    name: {
      control: 'select',
      options: sceneOptions.map(({ value }) => value),
    },
  },
  beforeEach: () => {
    setStorageUser('storybook');
    clearStored();
  },
  parameters: {
    docs: {
      description: {
        component:
          'A scene paints a canvas behind the new chat page. It knows where the message box is and hears when you type or send. It never takes clicks or moves the layout, and with reduced motion it is one still picture.',
      },
    },
    layout: 'fullscreen',
  },
  title: 'Patterns/Home scene',
});

export const Default = meta.story({
  args: { day: new Date(2026, 11, 24), name: 'auto' },
});

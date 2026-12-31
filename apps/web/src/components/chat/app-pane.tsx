import { AppView } from '@/components/artifacts/app-view';
import { updatesApp } from '@/components/chat/run-facts';
import type { Step } from '@/components/chat/spans';
import type { useTranscript } from '@/components/chat/transcript-state';
import { madeApp } from '@/components/tools/artifacts';
import { useMediaQuery } from '@/lib/media';
import { useCallback, useMemo } from 'react';

export function useAppPane({
  app,
  focusComposer,
  id,
  onApp,
  steps,
  transcript: { history, live, results },
}: {
  app: string | undefined;
  focusComposer: () => void;
  id: number;
  onApp: ((app: string | undefined) => void) | undefined;
  steps: readonly Step[];
  transcript: ReturnType<typeof useTranscript>;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');

  const roomy = wide && onApp !== undefined;

  const show = useCallback(
    (next: string | undefined) => {
      onApp?.(next);
      focusComposer();
    },
    [focusComposer, onApp]
  );

  const opener = useMemo(
    () => (roomy ? { open: show, shown: app } : undefined),
    [app, roomy, show]
  );

  return {
    opener,
    pane: app !== undefined && roomy && (
      <section
        aria-label='App'
        className='flex h-full min-h-0 flex-col bg-background'
      >
        <AppView
          key={app}
          artifactId={app}
          beside={{
            focusComposer,
            made: madeApp(history, app),
            onClose: () => show(undefined),
            updating: live !== undefined && updatesApp(app, steps, results),
          }}
          conversationId={id}
        />
      </section>
    ),
  };
}

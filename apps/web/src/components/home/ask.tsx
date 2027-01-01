import { ComposerDrop } from '@/components/composer/composer-drop';
import { StartComposer } from '@/components/composer/start-composer';
import {
  latestVersionQueryOptions,
  loadedVersionQueryOptions,
} from '@/lib/data/version';
import { alertTag } from '@/lib/feel/alerts';
import { focusBlank } from '@/lib/focus';
import { host } from '@/lib/host';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef } from 'react';

function close() {
  void host.call('ask.close').catch(() => undefined);
}

export function Ask() {
  const input = useRef<HTMLTextAreaElement>(null);
  const loaded = useQuery(loadedVersionQueryOptions).data?.version;
  const latest = useQuery(latestVersionQueryOptions).data?.version;

  const onHide = useEffectEvent(() => {
    if (document.hidden && loaded && latest && loaded !== latest) {
      window.location.reload();
    }
  });

  useEffect(() => {
    const focus = () => focusBlank(input.current);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        close();
      }
    };

    const onVisibility = () => onHide();

    focus();

    window.addEventListener('focus', focus);
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('focus', focus);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <ComposerDrop>
      <main
        className='h-full p-10'
        onPointerDown={({ currentTarget, target }) => {
          if (target === currentTarget) {
            close();
          }
        }}
      >
        <div className='rounded-3xl shadow-xl'>
          <StartComposer
            draft='ask'
            inputRef={input}
            onStart={(id) =>
              void host
                .call('ask.open', { tag: alertTag(id) })
                .catch(() => undefined)
            }
          />
        </div>
      </main>
    </ComposerDrop>
  );
}

import { placeFrom } from '@/lib/place';
import { placeItem } from '@/lib/server';
import { useTheme } from '@/lib/theme';
import type { LabPlace } from '@lab/protocol/extension';
import { useEffect, useRef, useState } from 'react';

import { Bar } from './bar';

export function Frame({
  server,
  start,
}: {
  server: string;
  start: LabPlace | null;
}) {
  const frame = useRef<HTMLIFrameElement>(null);

  const [place, setPlace] = useState(start);

  useTheme(place?.dark);

  useEffect(() => {
    const onMessage = ({ data, origin, source }: MessageEvent<unknown>) => {
      if (origin !== server || source !== frame.current?.contentWindow) {
        return;
      }

      const next = placeFrom(data, server);

      if (next) {
        setPlace(next);
        void placeItem.setValue(next);
      }
    };

    window.addEventListener('message', onMessage);

    return () => window.removeEventListener('message', onMessage);
  }, [server]);

  return (
    <div className='flex h-svh flex-col'>
      <Bar address={`${server}${place?.path ?? '/'}`} />
      <iframe
        allow='clipboard-write; fullscreen; geolocation; microphone; screen-wake-lock; web-share'
        className='min-h-0 w-full flex-1'
        ref={frame}
        sandbox='allow-downloads allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts'
        src={`${server}${start?.path ?? '/'}`}
        title='Lab'
      />
    </div>
  );
}

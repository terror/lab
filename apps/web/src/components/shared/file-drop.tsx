import { LiveMark } from '@/components/ui/live-mark';
import { useMoment } from '@/lib/feel/moment';
import { cn } from '@/lib/utils';
import { type DragEvent, type ReactNode, useRef, useState } from 'react';

const REACH = 240;

function carriesFiles({ dataTransfer }: DragEvent) {
  return dataTransfer.types.includes('Files');
}

function aim(mark: SVGSVGElement, { clientX, clientY }: DragEvent) {
  const { height, left, top, width } = mark.getBoundingClientRect();

  const x = clientX - left - width / 2;

  const y = clientY - top - height / 2;

  const near = Math.max(0, 1 - Math.hypot(x, y) / REACH);

  mark.style.setProperty('--near', near.toFixed(2));
  mark.style.setProperty('--from-x', `${(x / width) * 32 - 6}px`);
  mark.style.setProperty('--from-y', `${(y / height) * 32 - 8}px`);
}

export function FileDrop({
  children,
  label,
  onFiles,
}: {
  children: ReactNode;
  label: string;
  onFiles: ((files: File[]) => void) | undefined;
}) {
  const [over, setOver] = useState(false);
  const entered = useRef<EventTarget>(null);
  const mark = useRef<SVGSVGElement>(null);
  const open = useMoment('drop.open');
  const swallow = useMoment('drop.swallow');

  return (
    <div
      className='relative flex min-h-0 flex-1 flex-col'
      onDragEnter={({ target }) => {
        entered.current = target;
      }}
      onDragLeave={({ target }) => {
        if (target === entered.current) {
          setOver(false);
        }
      }}
      onDragOver={(event) => {
        if (!carriesFiles(event)) {
          return;
        }

        if (event.isDefaultPrevented()) {
          setOver(false);
          return;
        }

        event.preventDefault();

        if (!onFiles) {
          event.dataTransfer.dropEffect = 'none';
          return;
        }

        setOver(true);

        if (mark.current) {
          aim(mark.current, event);
        }
      }}
      onDrop={(event) => {
        setOver(false);

        if (!carriesFiles(event) || event.isDefaultPrevented()) {
          return;
        }

        event.preventDefault();

        if (onFiles) {
          onFiles([...event.dataTransfer.files]);
          swallow.play();
        }
      }}
    >
      {children}
      {(over || swallow.on) && (
        <div
          className={cn(
            'absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-background/90 text-sm font-medium',
            !over && 'pointer-events-none'
          )}
          data-slot='file-drop'
          data-swallow={(swallow.on && !over) || undefined}
        >
          <LiveMark
            ref={mark}
            className='size-16'
            state={swallow.mark ?? open.mark}
          />
          <span className={cn(!over && 'invisible')}>{label}</span>
        </div>
      )}
    </div>
  );
}

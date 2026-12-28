import { type DragEvent, type ReactNode, useRef, useState } from 'react';

function carriesFiles({ dataTransfer }: DragEvent) {
  return dataTransfer.types.includes('Files');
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

        event.preventDefault();

        if (!onFiles) {
          event.dataTransfer.dropEffect = 'none';
          return;
        }

        setOver(true);
      }}
      onDrop={(event) => {
        setOver(false);

        if (carriesFiles(event)) {
          event.preventDefault();
          onFiles?.([...event.dataTransfer.files]);
        }
      }}
    >
      {children}
      {over && (
        <div className='absolute inset-3 z-10 flex items-center justify-center rounded-card border-2 border-dashed bg-background/90 text-sm font-medium'>
          {label}
        </div>
      )}
    </div>
  );
}

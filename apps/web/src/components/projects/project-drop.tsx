import { type DragEvent, type ReactNode, useState } from 'react';

function carriesFiles({ dataTransfer }: DragEvent) {
  return dataTransfer.types.includes('Files');
}

export function ProjectDrop({
  children,
  onFiles,
}: {
  children: ReactNode;
  onFiles: (files: File[]) => void;
}) {
  const [over, setOver] = useState(false);

  return (
    <div
      className='relative flex min-h-0 flex-1 flex-col'
      onDragLeave={({ currentTarget, relatedTarget }) => {
        if (
          !(relatedTarget instanceof Node) ||
          !currentTarget.contains(relatedTarget)
        ) {
          setOver(false);
        }
      }}
      onDragOver={(event) => {
        if (carriesFiles(event)) {
          event.preventDefault();
          setOver(true);
        }
      }}
      onDrop={(event) => {
        setOver(false);

        if (carriesFiles(event)) {
          event.preventDefault();
          onFiles([...event.dataTransfer.files]);
        }
      }}
    >
      {children}
      {over && (
        <div className='pointer-events-none absolute inset-3 z-10 flex items-center justify-center rounded-card border-2 border-dashed bg-background/90 text-sm font-medium'>
          Drop to add to this project
        </div>
      )}
    </div>
  );
}

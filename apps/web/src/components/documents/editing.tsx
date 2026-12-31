import type { EditorHandle, EditorProps } from '@/components/documents/editor';
import { type SaveState, useSaves } from '@/components/documents/saves';
import { LoadError } from '@/components/shared/load-error';
import { Skeleton } from '@/components/ui/skeleton';
import { useUser } from '@/lib/data/auth';
import { type SavedVersion, useUploadContent } from '@/lib/data/chat-documents';
import type { OfficeKind } from '@/lib/office/losses';
import {
  type ComponentType,
  type Ref,
  Suspense,
  lazy,
  useImperativeHandle,
  useState,
} from 'react';

const editors: Record<OfficeKind, ComponentType<EditorProps>> = {
  docx: lazy(() => import('@/components/documents/word-editor')),
  pptx: lazy(() => import('@/components/documents/powerpoint-editor')),
  xlsx: lazy(() => import('@/components/documents/excel-editor')),
};

export type EditingHandle = {
  copy: () => Promise<Blob>;
  flush: () => Promise<SavedVersion | undefined>;
};

type EditingProps = {
  conversationId: number;
  handle?: Ref<EditingHandle>;
  id: string | null;
  kind: OfficeKind;
  onSaved: (saved: SavedVersion) => void;
  onState: (state: SaveState) => void;
  original: string;
  paused: boolean;
  readOnly: boolean;
  version: SavedVersion;
};

function EditorLoading() {
  return (
    <div className='h-full p-4'>
      <Skeleton className='size-full rounded-card' />
    </div>
  );
}

function OpenEditor({
  bytes,
  content,
  conversationId,
  handle,
  id,
  kind,
  onFail,
  onSaved,
  onState,
  original,
  paused,
  readOnly,
  version,
}: EditingProps & Pick<EditorProps, 'bytes' | 'content' | 'onFail'>) {
  const { name } = useUser();

  const Editor = editors[kind];

  const { copy, editor, flush, onChange, onSave } = useSaves({
    conversationId,
    kind,
    onSaved,
    onState,
    original,
    start: { ...version, content, id },
  });

  useImperativeHandle(handle, () => ({ copy, flush }));

  return (
    <Suspense fallback={<EditorLoading />}>
      <Editor
        author={name}
        bytes={bytes}
        content={content}
        handle={editor satisfies Ref<EditorHandle>}
        onChange={onChange}
        onFail={onFail}
        onSave={onSave}
        paused={paused}
        readOnly={readOnly}
      />
    </Suspense>
  );
}

export function Editing(props: EditingProps) {
  const { data, isLoadingError, refetch } = useUploadContent(
    props.version.uploadId
  );

  const [failed, setFailed] = useState(false);

  if (failed || isLoadingError) {
    return (
      <div className='flex h-full items-center justify-center px-6'>
        <LoadError
          onRetry={async () => {
            await refetch();
            setFailed(false);
          }}
          subject='this file'
        />
      </div>
    );
  }

  if (!data) {
    return <EditorLoading />;
  }

  return (
    <OpenEditor
      {...props}
      {...data}
      onFail={(error) => {
        window.reportError(error);
        setFailed(true);
      }}
    />
  );
}

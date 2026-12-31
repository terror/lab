import type { EditorProps } from '@/components/documents/editor';
import { configureFontCdn } from '@betteroffice/fonts';
import {
  type PptxAsyncEditorApi,
  type PptxCommandId,
  PptxEditor,
} from '@betteroffice/pptx-react';
import { useImperativeHandle, useRef } from 'react';

configureFontCdn({ baseUrl: false, remote: 'off' });

const NOTES_HEIGHT = 500;

const hidden: PptxCommandId[] = ['exportPng', 'save'];

const autosave = { idleMs: 2_000, maxMs: 30_000 };

export default function PowerPointEditor({
  bytes,
  handle,
  onChange,
  onFail,
  onSave,
  paused,
  readOnly,
}: EditorProps) {
  const editor = useRef<PptxAsyncEditorApi>(null);
  const tapped = useRef<HTMLTextAreaElement>(null);

  useImperativeHandle(handle, () => ({
    commit: async () => {
      if (!readOnly) {
        await editor.current?.flushPendingInput();
      }
    },
    save: async () => {
      await editor.current?.save();
    },
  }));

  return (
    <div
      className='h-full bg-white scheme-light [&_[data-testid=pptx-proposals-button]]:hidden! in-data-[keyboard=open]:[&_div:has(>aside)]:hidden! in-data-[keyboard=open]:[&_label:has(textarea):not(:focus-within)]:hidden!'
      onClickCapture={() => {
        tapped.current?.focus({ preventScroll: true });
        tapped.current = null;
      }}
      onTouchEndCapture={() => {
        const { activeElement } = document;

        tapped.current =
          activeElement instanceof HTMLTextAreaElement ? activeElement : null;
      }}
    >
      <PptxEditor
        autosave={!paused && autosave}
        downloadOnSave={false}
        file={bytes}
        hiddenToolbarCommands={hidden}
        onDocumentChange={onChange}
        onError={onFail}
        onReady={(api) => {
          editor.current = api;

          return () => {
            editor.current = null;
          };
        }}
        onSave={(saved) =>
          onSave(new Blob([new Uint8Array(saved)]), {
            dropped: false,
            unformatted: false,
          })
        }
        readOnly={readOnly}
        showNotes={window.innerHeight > NOTES_HEIGHT}
        style={{ height: '100%' }}
      />
    </div>
  );
}

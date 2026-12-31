import type { EditorProps } from '@/components/documents/editor';
import { usePreference } from '@/lib/data/preferences';
import { DocxEditor, type DocxEditorRef } from '@betteroffice/docx-react';
import '@betteroffice/docx-react/styles.css';
import { configureFontCdn } from '@betteroffice/fonts';
import { useImperativeHandle, useRef } from 'react';

configureFontCdn({ baseUrl: false, remote: 'off' });

const autosave = { idleMs: 2_000, maxMs: 30_000 };

export default function WordEditor({
  author,
  content,
  handle,
  onChange,
  onFail,
  onSave,
  paused,
  readOnly,
}: EditorProps) {
  const [theme] = usePreference('theme');
  const editor = useRef<DocxEditorRef>(null);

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
    <DocxEditor
      ref={editor}
      author={author}
      autosave={!paused && autosave}
      colorMode={theme}
      documentBuffer={content}
      downloadOnSave={false}
      onDocumentChange={onChange}
      onError={(error, info) => {
        if (!info?.recoverable) {
          onFail(error);
        }
      }}
      onSave={(saved, info) =>
        onSave(new Blob([saved]), {
          dropped: (info?.structureDropped?.length ?? 0) > 0,
          unformatted: (info?.keptUnchanged?.paragraphs.length ?? 0) > 0,
        })
      }
      readOnly={readOnly}
      renderLogo={() => null}
      showFileOpen={false}
      showHelpMenu={false}
      showOutlineButton={false}
      style={{ height: '100%' }}
    />
  );
}

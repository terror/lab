import type { EditorProps } from '@/components/documents/editor';
import { notifyError } from '@/lib/feel/notify';
import { hasFixedRows } from '@/lib/office/losses';
import { configureFontCdn } from '@betteroffice/fonts';
import { type XlsxAsyncEditorApi, XlsxEditor } from '@betteroffice/xlsx-react';
import { type SyntheticEvent, useImperativeHandle, useRef } from 'react';

configureFontCdn({ baseUrl: false, remote: 'off' });

const autosave = { idleMs: 2_000, maxMs: 30_000 };

const structural = ['Columns', 'Rows']
  .flatMap((name) => [`delete${name}`, `insert${name}`])
  .map((command) => `[data-entry^="${command}"]`)
  .join();

export default function ExcelEditor({
  bytes,
  content,
  handle,
  onChange,
  onFail,
  onSave,
  paused,
  readOnly,
}: EditorProps) {
  const editor = useRef<XlsxAsyncEditorApi>(null);
  const fixed = useRef(true);

  useImperativeHandle(handle, () => ({
    commit: async () => {
      if (!readOnly) {
        await editor.current?.version();
      }
    },
    save: async () => {
      await editor.current?.save();
    },
  }));

  const checkRows = async () => {
    fixed.current = await hasFixedRows(content);
  };

  const guard = (event: SyntheticEvent) => {
    const { target } = event;

    if (
      !fixed.current ||
      !(target instanceof Element) ||
      !target.closest(structural)
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    target.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Tab' })
    );

    notifyError(
      'Lab can’t add or delete rows and columns in a file with tables or sparklines yet.'
    );
  };

  return (
    <div
      className='h-full bg-white scheme-light [&_[data-testid=xlsx-export-png]]:hidden! [&_[data-testid=xlsx-proposals-button]]:hidden! [&_[data-testid=xlsx-save]]:hidden!'
      onClickCapture={guard}
      onKeyDownCapture={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          guard(event);
        }
      }}
    >
      <XlsxEditor
        autosave={!paused && autosave}
        downloadOnSave={false}
        file={bytes}
        onDocumentChange={onChange}
        onError={onFail}
        onReady={(api) => {
          editor.current = api;

          void checkRows();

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
        showSheetHeaders
        style={{ height: '100%' }}
      />
    </div>
  );
}

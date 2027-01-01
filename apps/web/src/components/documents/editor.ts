import type { Ref } from 'react';

export type EditorHandle = {
  commit: () => Promise<void>;
  save: () => Promise<void>;
};

export type SaveReport = { dropped: boolean; unformatted: boolean };

export type EditorProps = {
  author: string;
  bytes: ArrayBuffer;
  content: Blob;
  handle: Ref<EditorHandle>;
  onChange: () => void;
  onFail: (error: Error) => void;
  onSave: (content: Blob, report?: SaveReport) => void;
  paused: boolean;
  readOnly: boolean;
};

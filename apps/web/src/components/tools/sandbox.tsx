import { DocumentCard } from '@/components/files/document-card';
import { FileChip } from '@/components/files/file-chip';
import { ImageCard } from '@/components/files/image-card';
import { uploadUrl } from '@/lib/data/uploads';
import { formatBytes } from '@/lib/format';
import {
  Download,
  FilePen,
  FileText,
  FolderTree,
  SquareTerminal,
  Upload,
} from 'lucide-react';

import { field, pathTitle, readRange, seconds, text } from './format';
import { PreviewCode, PreviewList, PreviewPassage } from './previews';
import type { ToolRenderers, TypedView } from './types';

function Terminal({ active, args, output }: TypedView<'sandbox_exec'>) {
  const command = text(args.command) ?? '';

  const body = active ? output : output.replace(/^Exit code[^\n]*\n*/, '');

  return (
    <pre className='max-h-80 overflow-auto rounded-card bg-foreground/4 px-3.5 py-3 font-mono text-xs/relaxed whitespace-pre-wrap text-foreground/80'>
      <span className='text-muted-foreground'>$ </span>
      {command}
      {body && `\n${body.trimEnd()}`}
    </pre>
  );
}

function SavedFile({ details }: TypedView<'sandbox_save'>) {
  if (!details) {
    return undefined;
  }

  const { mimeType, name, size, uploadId } = details;

  if (mimeType.startsWith('image/')) {
    return (
      <ImageCard className='max-h-72' name={name} src={uploadUrl(uploadId)} />
    );
  }

  if (mimeType === 'application/pdf') {
    return <DocumentCard name={name} uploadId={uploadId} />;
  }

  return <FileChip href={uploadUrl(uploadId)} name={name} size={size} />;
}

function Listing({ output }: TypedView<'sandbox_list'>) {
  return output ? (
    <pre className='max-h-64 overflow-auto rounded-card bg-foreground/4 px-3.5 py-3 font-mono text-xs/relaxed whitespace-pre-wrap text-foreground/80'>
      {output}
    </pre>
  ) : undefined;
}

function filePreview({
  details,
}: TypedView<'sandbox_edit' | 'sandbox_upload' | 'sandbox_write'>) {
  if (!details) {
    return undefined;
  }

  return (
    <PreviewList
      items={[
        {
          key: details.path,
          label: details.path,
          meta: formatBytes(details.size),
        },
      ]}
    />
  );
}

function marked(value: unknown, sign: string) {
  if (typeof value !== 'string' || !value) {
    return [];
  }

  return value.split('\n').map((line) => `${sign} ${line}`);
}

function changedText(value: unknown) {
  const edits: readonly unknown[] = Array.isArray(value) ? value : [];

  return edits
    .map((edit) =>
      [
        ...marked(field(edit, 'old'), '-'),
        ...marked(field(edit, 'new'), '+'),
      ].join('\n')
    )
    .join('\n\n');
}

export const sandboxRenderers = {
  sandbox_edit: {
    icon: FilePen,
    preview: (view) => {
      const changed = changedText(view.args.edits);

      return changed ? <PreviewCode>{changed}</PreviewCode> : filePreview(view);
    },
    summary: ({ details }) => details && formatBytes(details.size),
    title: pathTitle('Editing a file', 'Edited'),
  },
  sandbox_exec: {
    icon: SquareTerminal,
    preview: (view) => <Terminal {...view} />,
    summary: ({ details }) => {
      if (!details) {
        return undefined;
      }

      const time = seconds(details.durationMs);

      return `exit ${details.exitCode}${time ? ` · ${time}` : ''}`;
    },
    title: ({ active, args }) => {
      const command = text(args.command)?.split('\n')[0] ?? 'a command';

      return `${active ? 'Running' : 'Ran'} ${command}`;
    },
  },
  sandbox_list: {
    icon: FolderTree,
    preview: (view) => <Listing {...view} />,
    title: ({ active, args }) =>
      `${active ? 'Listing' : 'Listed'} ${text(args.path) ?? 'files'}`,
  },
  sandbox_read: {
    icon: FileText,
    preview: ({ details }) => {
      const passage = text(details?.passage);

      return passage ? <PreviewPassage>{passage}</PreviewPassage> : undefined;
    },
    summary: ({ details }) => readRange(details),
    title: pathTitle('Reading a file', 'Read'),
  },
  sandbox_save: {
    icon: Download,
    inline: (view) => <SavedFile {...view} />,
    title: ({ active, details }) => {
      const name = text(details?.name);

      if (active) {
        return 'Saving a file';
      }

      return name ? `Saved ${name} to your library` : 'Saved a file';
    },
    yields: 'file',
  },
  sandbox_upload: {
    icon: Upload,
    preview: filePreview,
    title: pathTitle('Copying a library file', 'Copied a library file to'),
  },
  sandbox_write: {
    icon: FilePen,
    preview: (view) => {
      const content = text(view.args.content);

      return content ? <PreviewCode>{content}</PreviewCode> : filePreview(view);
    },
    summary: ({ details }) => details && formatBytes(details.size),
    title: pathTitle('Writing a file', 'Wrote'),
  },
} satisfies Partial<ToolRenderers>;

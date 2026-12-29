import { DocumentCard } from '@/components/files/document-card';
import { FileChip } from '@/components/files/file-chip';
import { ImageCard } from '@/components/files/image-card';
import { uploadUrl } from '@/lib/data/uploads';
import { formatBytes } from '@/lib/format';
import {
  ArrowLeftRight,
  Download,
  FilePen,
  FileSearch,
  FileText,
  FolderTree,
  SquareTerminal,
  Upload,
} from 'lucide-react';

import {
  counted,
  field,
  namedTitle,
  pathTitle,
  quoted,
  readRange,
  seconds,
  text,
} from './format';
import { PreviewCode, PreviewList, passagePreview } from './previews';
import type { ToolRenderers, ToolView, TypedView } from './types';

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

function writtenSize({ details }: { details: { size?: number } | undefined }) {
  return details?.size === undefined ? undefined : formatBytes(details.size);
}

function filePreview({
  details,
}: TypedView<'sandbox_edit' | 'sandbox_upload' | 'sandbox_write'>) {
  if (details?.path === undefined) {
    return undefined;
  }

  return (
    <PreviewList
      items={[
        {
          key: details.path,
          label: details.path,
          meta: writtenSize({ details }),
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

function placed<View extends Pick<ToolView, 'active' | 'args' | 'details'>>(
  title: (view: View) => string,
  where = 'on'
) {
  return (view: View) => {
    if (view.active && field(view.details, 'asking') === true) {
      return 'Waiting for you to answer on your Mac';
    }

    return [view.args.computer, field(view.details, 'computer')].includes('mac')
      ? `${title(view)} ${where} your Mac`
      : title(view);
  };
}

const savedTitle = namedTitle(
  ({ details }: TypedView<'sandbox_save'>) => details?.name,
  { named: (name) => `${name} to your library`, unnamed: 'a file' }
);

function moveTitle({ active, args, details }: TypedView<'computer_move'>) {
  const place = args.to === 'mac' ? 'your Mac' : 'the cloud';

  if (active) {
    return details?.asking
      ? 'Waiting for you to answer on your Mac'
      : `Moving to ${place}`;
  }

  return details?.moved === false
    ? `Copied files to ${place}`
    : `Moved to ${place}`;
}

export const sandboxRenderers = {
  computer_move: {
    declined: 'Didn’t move this chat',
    icon: ArrowLeftRight,
    preview: ({ details }) =>
      details?.files?.length ? (
        <PreviewList
          items={details.files.map((name) => ({ key: name, label: name }))}
        />
      ) : undefined,
    title: moveTitle,
  },
  sandbox_edit: {
    icon: FilePen,
    preview: (view) => {
      const changed = changedText(view.args.edits);

      return changed ? <PreviewCode>{changed}</PreviewCode> : filePreview(view);
    },
    summary: writtenSize,
    title: placed(pathTitle('Editing a file', 'Edited')),
  },
  sandbox_exec: {
    icon: SquareTerminal,
    preview: (view) => <Terminal {...view} />,
    summary: ({ details }) => {
      if (details?.exitCode === undefined) {
        return undefined;
      }

      const time = seconds(details.durationMs);

      return `exit ${details.exitCode}${time ? ` · ${time}` : ''}`;
    },
    title: placed(({ active, args }) => {
      const command = text(args.command)?.split('\n')[0] ?? 'a command';

      return `${active ? 'Running' : 'Ran'} ${command}`;
    }),
  },
  sandbox_list: {
    icon: FolderTree,
    preview: ({ output }) =>
      output ? <PreviewCode>{output}</PreviewCode> : undefined,
    title: placed(
      ({ active, args }) =>
        `${active ? 'Listing' : 'Listed'} ${text(args.path) ?? 'files'}`
    ),
  },
  sandbox_read: {
    icon: FileText,
    preview: passagePreview,
    summary: ({ details }) => readRange(details),
    title: placed(pathTitle('Reading a file', 'Read')),
  },
  sandbox_save: {
    icon: Download,
    inline: (view) => <SavedFile {...view} />,
    title: placed(savedTitle('Saving a file', 'Saved'), 'from'),
    yields: 'file',
  },
  sandbox_search: {
    icon: FileSearch,
    preview: ({ output }) =>
      output ? <PreviewCode>{output}</PreviewCode> : undefined,
    summary: ({ details }) => counted(details?.count, 'result'),
    title: placed(
      ({ active, args }) =>
        `${active ? 'Searching' : 'Searched'} files${quoted(args.pattern ?? args.glob)}`
    ),
  },
  sandbox_upload: {
    icon: Upload,
    preview: filePreview,
    title: placed(
      pathTitle('Copying a library file', 'Copied a library file to')
    ),
  },
  sandbox_write: {
    icon: FilePen,
    preview: (view) => {
      const content = text(view.args.content);

      return content ? <PreviewCode>{content}</PreviewCode> : filePreview(view);
    },
    summary: writtenSize,
    title: placed(pathTitle('Writing a file', 'Wrote')),
  },
} satisfies Partial<ToolRenderers>;

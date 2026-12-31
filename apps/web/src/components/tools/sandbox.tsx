import { DocumentCard } from '@/components/files/document-card';
import { FileChip } from '@/components/files/file-chip';
import { ImageCard } from '@/components/files/image-card';
import { MediaPlayer, isMedia } from '@/components/files/media-player';
import { TextCard } from '@/components/files/text-card';
import { documentKindFor } from '@/lib/data/documents';
import { MAX_TEXT_BYTES, textFormat } from '@/lib/data/text-files';
import { uploadUrl } from '@/lib/data/uploads';
import { formatBytes } from '@/lib/format';
import type { ToolDetails } from '@lab/protocol/details';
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
  worded,
} from './format';
import { PreviewCode, listPreview, passagePreview } from './previews';
import { Terminal } from './terminal';
import type { Title, ToolRenderers, TypedView } from './types';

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

  const kind = documentKindFor(mimeType);

  if (kind) {
    return <DocumentCard kind={kind} name={name} uploadId={uploadId} />;
  }

  const url = uploadUrl(uploadId);

  const chip = <FileChip href={url} name={name} size={size} />;

  if (isMedia(mimeType)) {
    return (
      <div className='flex flex-col items-start gap-2'>
        <MediaPlayer
          className='max-h-72'
          mimeType={mimeType}
          name={name}
          url={url}
        />
        {chip}
      </div>
    );
  }

  if (textFormat(name) && size > 0 && size <= MAX_TEXT_BYTES) {
    return <TextCard name={name} uploadId={uploadId} />;
  }

  return chip;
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

  return listPreview([
    {
      key: details.path,
      label: details.path,
      meta: writtenSize({ details }),
    },
  ]);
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

type PlacedView = {
  args: { computer: unknown };
  details:
    | Pick<ToolDetails<'computer_move'>, 'asking' | 'computer'>
    | undefined;
};

const WAITING = 'Waiting for you to answer on your Mac';

function placed<View extends PlacedView>(
  { done, running }: Title<NoInfer<View>>,
  where = 'on'
): Title<View> {
  const place = ({ args, details }: View) =>
    [args.computer, details?.computer].includes('mac')
      ? ` ${where} your Mac`
      : '';

  return {
    done: (view) => `${worded(done, view)}${place(view)}`,
    running: (view) =>
      view.details?.asking ? WAITING : `${worded(running, view)}${place(view)}`,
  };
}

const savedTitle = namedTitle(
  ({ details }: TypedView<'sandbox_save'>) => details?.name,
  { named: (name) => `${name} to your library`, unnamed: 'a file' }
);

function destination({ args }: TypedView<'computer_move'>) {
  return args.to === 'mac' ? 'your Mac' : 'Lab’s computer';
}

function command({ args }: TypedView<'sandbox_exec'>) {
  return text(args.command)?.split('\n')[0] ?? 'a command';
}

export const sandboxRenderers = {
  computer_move: {
    declined: 'Didn’t move this chat',
    icon: ArrowLeftRight,
    preview: ({ details }) =>
      listPreview(details?.files?.map((name) => ({ key: name, label: name }))),
    title: {
      done: (view) =>
        `${view.details?.moved === false ? 'Copied files' : 'Moved'} to ${destination(view)}`,
      running: (view) =>
        view.details?.asking ? WAITING : `Moving to ${destination(view)}`,
    },
    work: 'thinking',
  },
  sandbox_edit: {
    icon: FilePen,
    preview: (view) => {
      const changed = changedText(view.args.edits);

      return changed ? <PreviewCode>{changed}</PreviewCode> : filePreview(view);
    },
    summary: writtenSize,
    title: placed(pathTitle('Editing a file', 'Edited')),
    work: 'writing',
  },
  sandbox_exec: {
    icon: SquareTerminal,
    preview: ({ active, args, output }) => (
      <Terminal
        command={text(args.command) ?? ''}
        output={active ? output : output.replace(/^Exit code[^\n]*\n*/, '')}
      />
    ),
    summary: ({ details }) => {
      if (details?.exitCode === undefined) {
        return undefined;
      }

      const time = seconds(details.durationMs);

      return `exit ${details.exitCode}${time ? ` · ${time}` : ''}`;
    },
    title: placed({
      done: (view) => `Ran ${command(view)}`,
      running: (view) => `Running ${command(view)}`,
    }),
    work: 'running',
  },
  sandbox_list: {
    icon: FolderTree,
    preview: ({ output }) =>
      output ? <PreviewCode>{output}</PreviewCode> : undefined,
    title: placed({
      done: ({ args }) => `Listed ${text(args.path) ?? 'files'}`,
      running: ({ args }) => `Listing ${text(args.path) ?? 'files'}`,
    }),
    work: 'searching',
  },
  sandbox_read: {
    icon: FileText,
    preview: passagePreview,
    summary: ({ details }) => readRange(details),
    title: placed(pathTitle('Reading a file', 'Read')),
    work: 'searching',
  },
  sandbox_save: {
    icon: Download,
    inline: (view) => <SavedFile {...view} />,
    title: placed(savedTitle('Saving a file', 'Saved'), 'from'),
    work: 'thinking',
  },
  sandbox_search: {
    icon: FileSearch,
    preview: ({ output }) =>
      output ? <PreviewCode>{output}</PreviewCode> : undefined,
    summary: ({ details }) => counted(details?.count, 'result'),
    title: placed({
      done: ({ args }) => `Searched files${quoted(args.pattern ?? args.glob)}`,
      running: ({ args }) =>
        `Searching files${quoted(args.pattern ?? args.glob)}`,
    }),
    work: 'searching',
  },
  sandbox_upload: {
    icon: Upload,
    preview: filePreview,
    title: placed(
      pathTitle('Copying a library file', 'Copied a library file to')
    ),
    work: 'thinking',
  },
  sandbox_write: {
    icon: FilePen,
    preview: (view) => {
      const content = text(view.args.content);

      return content ? <PreviewCode>{content}</PreviewCode> : filePreview(view);
    },
    summary: writtenSize,
    title: placed(pathTitle('Writing a file', 'Wrote')),
    work: 'writing',
  },
} satisfies Partial<ToolRenderers>;

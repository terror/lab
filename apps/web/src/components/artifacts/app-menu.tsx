import {
  DeleteApp,
  LeaveApp,
  ShareApp,
} from '@/components/artifacts/app-people';
import { AppSources } from '@/components/artifacts/app-sources';
import { DialogForm } from '@/components/shared/dialog-form';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { useCopyArtifact, useRenameArtifact } from '@/lib/data/artifacts';
import { useAppOnHome, useHomeUpdate } from '@/lib/data/home-apps';
import { useWorkspacePeople } from '@/lib/data/sharing';
import { ARTIFACT_TITLE_LENGTH } from '@lab/protocol/details';
import { useNavigate } from '@tanstack/react-router';
import {
  Copy,
  Download,
  Ellipsis,
  House,
  LogOut,
  Pencil,
  Rss,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';

type App = { artifactId: string; conversationId: number; title: string };

function RenameForm({
  app: { artifactId, conversationId, title },
  onClose,
}: {
  app: App;
  onClose: () => void;
}) {
  const [name, setName] = useState(title);
  const rename = useRenameArtifact(conversationId, artifactId);

  const onSubmit = () => {
    rename.mutate(name.trim(), { onSuccess: onClose });
  };

  return (
    <DialogForm
      action='Save'
      description='The new name shows everywhere the app does.'
      label='App'
      onCancel={onClose}
      onSubmit={onSubmit}
      ready={Boolean(name.trim()) && !rename.isPending}
      title='Rename app'
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor='app-name'>Name</FieldLabel>
          <Input
            autoComplete='off'
            data-1p-ignore
            id='app-name'
            maxLength={ARTIFACT_TITLE_LENGTH}
            onChange={(event) => setName(event.target.value)}
            value={name}
          />
        </Field>
      </FieldGroup>
    </DialogForm>
  );
}

export function AppMenu({
  app,
  children,
  className,
  guest = false,
  onDownload,
  owned,
  size = 'icon',
}: {
  app: App;
  children?: ReactNode;
  className?: string;
  guest?: boolean;
  onDownload?: () => void;
  owned: boolean;
  size?: 'icon' | 'icon-sm';
}) {
  const { artifactId, conversationId, title } = app;

  const [open, setOpen] = useState<
    'delete' | 'leave' | 'rename' | 'share' | 'sources'
  >();
  const people = useWorkspacePeople();
  const { data: onHome = false } = useAppOnHome(conversationId, artifactId);
  const place = useHomeUpdate(conversationId, artifactId);
  const copy = useCopyArtifact(conversationId, artifactId);
  const navigate = useNavigate();

  const close = () => setOpen(undefined);

  const sharable = owned && (people.data?.people ?? []).length > 0;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            className={className}
            label={`Options for ${title}`}
            size={size}
            tip='Options'
          >
            <Ellipsis aria-hidden='true' />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end'>
          {children}
          {sharable && (
            <DropdownMenuItem onSelect={() => setOpen('share')}>
              <UserPlus aria-hidden='true' />
              Share
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            disabled={place.isPending}
            onSelect={() => place.mutate(!onHome)}
          >
            <House aria-hidden='true' />
            {onHome ? 'Remove from home' : 'Add to home'}
          </DropdownMenuItem>
          {owned && (
            <DropdownMenuItem onSelect={() => setOpen('rename')}>
              <Pencil aria-hidden='true' />
              Rename
            </DropdownMenuItem>
          )}
          {owned && (
            <DropdownMenuItem onSelect={() => setOpen('sources')}>
              <Rss aria-hidden='true' />
              Live data
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            disabled={copy.isPending}
            onSelect={() =>
              copy.mutate(undefined, {
                onSuccess: ({ id }) =>
                  void navigate({
                    params: { artifactId, conversationId: id },
                    to: '/apps/$conversationId/$artifactId',
                  }),
              })
            }
          >
            <Copy aria-hidden='true' />
            Make your own
          </DropdownMenuItem>
          {onDownload && (
            <DropdownMenuItem onSelect={onDownload}>
              <Download aria-hidden='true' />
              Download
            </DropdownMenuItem>
          )}
          {guest && (
            <DropdownMenuItem onSelect={() => setOpen('leave')}>
              <LogOut aria-hidden='true' />
              Leave app
            </DropdownMenuItem>
          )}
          {owned && (
            <DropdownMenuItem
              onSelect={() => setOpen('delete')}
              variant='destructive'
            >
              <Trash2 aria-hidden='true' />
              Delete app
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        onOpenChange={(next) => !next && close()}
        open={open === 'rename'}
      >
        <DialogContent className='sm:max-w-md'>
          {open === 'rename' && <RenameForm app={app} onClose={close} />}
        </DialogContent>
      </Dialog>
      <ShareApp app={app} onClose={close} open={open === 'share'} />
      <AppSources app={app} onClose={close} open={open === 'sources'} />
      <DeleteApp app={app} onClose={close} open={open === 'delete'} />
      <LeaveApp app={app} onClose={close} open={open === 'leave'} />
    </>
  );
}

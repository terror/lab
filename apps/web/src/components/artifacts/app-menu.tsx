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
import { ARTIFACT_TITLE_LENGTH } from '@lab/protocol/details';
import { useNavigate } from '@tanstack/react-router';
import { Copy, Download, Ellipsis, Pencil } from 'lucide-react';
import { useState } from 'react';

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
  className,
  onDownload,
  owned,
  size = 'icon',
}: {
  app: App;
  className?: string;
  onDownload?: () => void;
  owned: boolean;
  size?: 'icon' | 'icon-sm';
}) {
  const { artifactId, conversationId, title } = app;

  const [renaming, setRenaming] = useState(false);
  const copy = useCopyArtifact(conversationId, artifactId);
  const navigate = useNavigate();

  const close = () => setRenaming(false);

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
          {owned && (
            <DropdownMenuItem onSelect={() => setRenaming(true)}>
              <Pencil aria-hidden='true' />
              Rename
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
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog onOpenChange={(open) => !open && close()} open={renaming}>
        <DialogContent className='sm:max-w-md'>
          {renaming && <RenameForm app={app} onClose={close} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

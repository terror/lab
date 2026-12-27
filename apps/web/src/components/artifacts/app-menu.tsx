import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { useCopyArtifact, useRenameArtifact } from '@/lib/data/artifacts';
import { ARTIFACT_TITLE_LENGTH } from '@lab/server/lengths';
import { useNavigate } from '@tanstack/react-router';
import { Copy, Download, Ellipsis, Pencil } from 'lucide-react';
import { type SubmitEvent, useState } from 'react';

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

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    rename.mutate(name.trim(), { onSuccess: onClose });
  };

  return (
    <form aria-label='App' className='flex flex-col gap-6' onSubmit={onSubmit}>
      <DialogHeader>
        <DialogTitle>Rename app</DialogTitle>
        <DialogDescription>
          The new name shows everywhere the app does.
        </DialogDescription>
      </DialogHeader>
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
        {rename.error && <FieldError>{rename.error.message}</FieldError>}
      </FieldGroup>
      <DialogFooter>
        <Button onClick={onClose} type='button' variant='ghost'>
          Cancel
        </Button>
        <Button disabled={!name.trim() || rename.isPending} type='submit'>
          Save
        </Button>
      </DialogFooter>
    </form>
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

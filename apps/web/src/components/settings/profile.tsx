import { Agents } from '@/components/settings/agents';
import { SettingRow } from '@/components/settings/setting-row';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { LoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Pills } from '@/components/ui/pills';
import { SectionHeading } from '@/components/ui/section-heading';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusNote } from '@/components/ui/status-note';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { UserAvatar } from '@/components/ui/user-avatar';
import { signOut, useUser } from '@/lib/data/auth';
import {
  memoryQueryOptions,
  updateMemory,
  useMemoryUpdate,
} from '@/lib/data/memory';
import { usePreference } from '@/lib/data/preferences';
import {
  deleteAccount,
  exportUrl,
  leave,
  removePicture,
  setName,
  setPicture,
  useAdmin,
  useProfileUpdate,
} from '@/lib/data/profile';
import { welcomeStart } from '@/lib/data/welcome';
import { useFormDraft } from '@/lib/form-draft';
import { cn } from '@/lib/utils';
import {
  INSTRUCTIONS_LENGTH,
  PERSON_NAME_LENGTH,
  REMOVAL_DAYS,
} from '@lab/protocol/lengths';
import type { FollowUp } from '@lab/protocol/preferences';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import {
  type ReactNode,
  type SubmitEvent,
  useId,
  useRef,
  useState,
} from 'react';
import { z } from 'zod';

import { SettingsHeader } from './settings-header';

const draftSchema = z.string().optional();

function EditableField({
  children,
  description,
  descriptionId,
  dirty,
  disabled,
  id,
  label,
  onSave,
  saved,
}: {
  children: ReactNode;
  description: string;
  descriptionId: string;
  dirty: boolean;
  disabled: boolean;
  id: string;
  label: string;
  onSave: () => void;
  saved: boolean;
}) {
  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (dirty && !disabled) {
      onSave();
    }
  };

  return (
    <form className='flex flex-col gap-2.5' onSubmit={onSubmit}>
      <div className='flex min-h-10 items-center gap-3'>
        <div className='flex min-w-0 flex-1 flex-col gap-0.5 text-sm'>
          <label className='font-medium' htmlFor={id}>
            {label}
          </label>
          <span className='text-muted-foreground' id={descriptionId}>
            {description}
          </span>
        </div>
        <div className='flex shrink-0 items-center gap-2.5'>
          <StatusNote>{saved && !dirty ? 'Saved' : undefined}</StatusNote>
          {dirty && (
            <Button disabled={disabled} size='sm' type='submit'>
              Save
            </Button>
          )}
        </div>
      </div>
      {children}
    </form>
  );
}

function Name() {
  const { name } = useUser();

  const [draft, setDraft] = useState<string>();

  const description = useId();

  const save = useProfileUpdate(setName);

  const value = draft ?? name;

  const onSave = () =>
    save.mutate(value, {
      onSuccess: () =>
        setDraft((current) => (current === value ? undefined : current)),
    });

  return (
    <EditableField
      description='How you appear in Lab.'
      descriptionId={description}
      dirty={value !== name}
      disabled={value.trim() === '' || save.isPending}
      id='name'
      label='Name'
      onSave={onSave}
      saved={save.isSuccess}
    >
      <Input
        aria-describedby={description}
        autoComplete='off'
        data-1p-ignore
        id='name'
        maxLength={PERSON_NAME_LENGTH}
        onChange={(event) => setDraft(event.target.value)}
        value={value}
      />
    </EditableField>
  );
}

function Instructions({ saved }: { saved: string }) {
  const { setValue, settle, value } = useFormDraft(
    'instructions',
    draftSchema,
    saved,
    true
  );

  const description = useId();

  const save = useMemoryUpdate(
    (instructions: string) => updateMemory({ instructions }),
    settle
  );

  return (
    <EditableField
      description='What Lab should know about you and how it should respond.'
      descriptionId={description}
      dirty={value !== saved}
      disabled={save.isPending}
      id='instructions'
      label='Instructions'
      onSave={() => save.mutate(value)}
      saved={save.isSuccess}
    >
      <Textarea
        aria-describedby={description}
        className='max-h-80 min-h-24 resize-none'
        id='instructions'
        maxLength={INSTRUCTIONS_LENGTH}
        onChange={(event) => setValue(event.target.value)}
        placeholder='I’m a software engineer. Keep answers short and show code first.'
        value={value}
      />
    </EditableField>
  );
}

function Picture() {
  const user = useUser();

  const upload = useProfileUpdate(setPicture);
  const remove = useProfileUpdate(removePicture);

  const [confirming, setConfirming] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const pending = upload.isPending || remove.isPending;

  const control = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          aria-busy={pending}
          className='size-10 rounded-full border-0 p-0'
          disabled={pending}
          label='Edit profile picture'
          variant='ghost'
        >
          <span aria-hidden='true'>
            <UserAvatar
              className={cn(
                'size-10 transition-opacity group-hover/button:opacity-80',
                pending && 'motion-safe:animate-pulse'
              )}
              user={user}
            />
            <span className='absolute -right-0.5 -bottom-0.5 flex size-4.5 items-center justify-center rounded-full bg-background text-muted-foreground shadow-xs ring-2 ring-background group-hover/button:text-foreground'>
              <Camera className='size-3' />
            </span>
          </span>
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <DropdownMenuItem onSelect={() => input.current?.click()}>
          <ImagePlus aria-hidden='true' />
          {user.image ? 'Change picture' : 'Upload picture'}
        </DropdownMenuItem>
        {user.image && (
          <DropdownMenuItem
            onSelect={() => setConfirming(true)}
            variant='destructive'
          >
            <Trash2 aria-hidden='true' />
            Remove picture
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className='flex flex-col gap-2'>
      <ul className='flex flex-col gap-0.5'>
        <SettingRow
          control={control}
          description='PNG, JPEG, GIF, or WebP.'
          label='Picture'
        />
      </ul>
      <input
        ref={input}
        accept='image/png,image/jpeg,image/gif,image/webp'
        aria-label='Upload picture'
        className='hidden'
        disabled={pending}
        onChange={(event) => {
          const [file] = event.target.files ?? [];

          if (file) {
            upload.mutate(file);
          }

          event.target.value = '';
        }}
        type='file'
      />
      <ConfirmDialog
        action='Remove'
        description='Lab will delete your picture and show your initials instead. This can’t be undone.'
        onConfirm={() => remove.mutate(undefined)}
        onOpenChange={setConfirming}
        open={confirming}
        title='Remove your picture?'
      />
    </div>
  );
}

const followUps: { label: string; value: FollowUp }[] = [
  { label: 'Steer', value: 'steer' },
  { label: 'Queue', value: 'queue' },
];

function Advanced() {
  const [developerMode, setDeveloperMode] = usePreference('developerMode');
  const [followUp, setFollowUp] = usePreference('followUp');

  return (
    <>
      <section className='flex flex-col gap-2'>
        <SectionHeading>Advanced</SectionHeading>
        <ul className='flex flex-col gap-0.5'>
          <SettingRow
            control={
              <Pills
                label='Messages during an answer'
                onValueChange={setFollowUp}
                options={followUps}
                value={followUp}
              />
            }
            description='Steer changes the current answer. Queue sends after it.'
            label='Messages during an answer'
          />
          <SettingRow
            control={
              <Switch
                checked={developerMode}
                id='developer-mode'
                onCheckedChange={setDeveloperMode}
              />
            }
            description='View and copy a trace of a chat from its menu, and connect a coding agent.'
            htmlFor='developer-mode'
            label='Developer mode'
          />
        </ul>
      </section>
      {developerMode && <Agents />}
    </>
  );
}

function GettingStarted() {
  const admin = useAdmin();

  return (
    <section className='flex flex-col gap-2'>
      <SectionHeading>Getting started</SectionHeading>
      <ul className='flex flex-col gap-0.5'>
        <SettingRow
          control={
            <Button asChild size='sm' variant='outline'>
              <Link
                aria-label='Open Welcome to Lab'
                search={welcomeStart(admin)}
                to='/welcome'
              >
                Open
              </Link>
            </Button>
          }
          description={
            admin
              ? 'Model providers, what Lab can do, and services you can connect.'
              : 'What Lab can do, and services you can connect.'
          }
          label='Welcome to Lab'
        />
        {admin && (
          <SettingRow
            control={
              <Button asChild size='sm' variant='outline'>
                <Link
                  aria-label='Open Invite your household'
                  search={{ step: 'invite' }}
                  to='/welcome'
                >
                  Open
                </Link>
              </Button>
            }
            description='Add people, and copy a link for each.'
            label='Invite your household'
          />
        )}
      </ul>
    </section>
  );
}

export function YourData() {
  const admin = useAdmin();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<'delete' | 'leave'>();

  const onClose = () => setOpen(undefined);

  const depart = useMutation({
    mutationFn: leave,
    onSuccess: () => signOut(queryClient),
  });

  const remove = useMutation({
    mutationFn: deleteAccount,
    onSuccess: () => signOut(queryClient),
  });

  const pending = depart.isPending || remove.isPending;

  return (
    <section className='flex flex-col gap-2'>
      <SectionHeading>Your data</SectionHeading>
      <ul className='flex flex-col gap-0.5'>
        <SettingRow
          control={
            <Button asChild size='sm' variant='outline'>
              <a download='lab-export.json' href={exportUrl}>
                Export data
              </a>
            </Button>
          }
          description='Your chats, settings, and memories.'
          label='Download a copy'
        />
        {!admin && (
          <SettingRow
            control={
              <Button
                disabled={pending}
                onClick={() => setOpen('leave')}
                size='sm'
                variant='outline'
              >
                Leave Lab
              </Button>
            }
            description={`Lose access right away. Your data is deleted after ${REMOVAL_DAYS} days.`}
            label='Leave Lab'
          />
        )}
        {!admin && (
          <SettingRow
            control={
              <Button
                disabled={pending}
                onClick={() => setOpen('delete')}
                size='sm'
                variant='destructive'
              >
                Delete account
              </Button>
            }
            description='Permanently delete your chats, projects, files, memories, connectors, and computer.'
            label='Delete account'
          />
        )}
      </ul>
      <ConfirmDialog
        action='Leave Lab'
        description={`You’ll be signed out right away. The admin can restore your access within ${REMOVAL_DAYS} days. After that, everything you have in Lab is permanently deleted.`}
        onConfirm={() => depart.mutate()}
        onOpenChange={onClose}
        open={open === 'leave'}
        title='Leave Lab?'
      >
        <Button asChild variant='outline'>
          <a download='lab-export.json' href={exportUrl}>
            Export data first
          </a>
        </Button>
      </ConfirmDialog>
      <ConfirmDialog
        action='Delete account'
        description='Your chats, projects, files, memories, connectors, and computer will be permanently deleted. This can’t be undone.'
        onConfirm={() => remove.mutate()}
        onOpenChange={onClose}
        open={open === 'delete'}
        title='Delete your account?'
      />
    </section>
  );
}

export function Profile() {
  const memory = useQuery(memoryQueryOptions);

  return (
    <>
      <SettingsHeader
        description='Your picture, name, instructions, and data.'
        section='profile'
      />
      <div className='flex flex-col gap-5'>
        <Picture />
        <Name />
        {memory.isPending && <Skeleton className='h-30 w-full rounded-md' />}
        {memory.isLoadingError && (
          <LoadError
            onRetry={() => memory.refetch()}
            subject='your instructions'
          />
        )}
        {memory.data && <Instructions saved={memory.data.instructions} />}
      </div>
      <Advanced />
      <GettingStarted />
      <YourData />
    </>
  );
}

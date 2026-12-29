import { SettingRow } from '@/components/settings/setting-row';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { CopyAction } from '@/components/shared/copy-action';
import { CompactLoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { SectionHeading } from '@/components/ui/section-heading';
import {
  sendKeyQueryOptions,
  useCreateSendKey,
  useRemoveSendKey,
} from '@/lib/data/send-key';
import { shortDate } from '@/lib/format';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

function CopyField({ label, text }: { label: string; text: string }) {
  return (
    <div className='flex items-start gap-2'>
      <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
        <span className='text-xs text-muted-foreground'>{label}</span>
        <code className='font-mono text-xs wrap-anywhere'>{text}</code>
      </div>
      <CopyAction
        label={`Copy ${label.toLowerCase()}`}
        size='icon-sm'
        text={text}
      />
    </div>
  );
}

function ShortcutSetup({ secret }: { secret: string }) {
  return (
    <div className='flex flex-col gap-3 rounded-card bg-muted p-3'>
      <CopyField label='Address' text={`${window.location.origin}/api/send`} />
      <CopyField label='Key' text={`Bearer ${secret}`} />
      <p className='text-xs text-muted-foreground'>
        Copy the key now, because Lab won’t show it again. Anyone who has it can
        start chats as you, so don’t share the shortcut either.
      </p>
      <ol className='flex list-decimal flex-col gap-1 pl-5 text-sm'>
        <li>
          In the Shortcuts app on your iPhone, create a shortcut and tap Edit.
        </li>
        <li>
          Add the action Get Contents of URL and paste the address into it.
        </li>
        <li>Tap the arrow beside the address and set Method to POST.</li>
        <li>
          Under Headers, add one called Authorization and paste the key as its
          text, including the word Bearer.
        </li>
        <li>
          Under Request Body, add a text field called content. For its text,
          pick Shortcut Input from the row above the keyboard.
        </li>
        <li>Tap the info button and turn on Show in Share Sheet.</li>
        <li>Tap the shortcut’s name and rename it Send to Lab.</li>
        <li>
          Share something to it, and choose Always Allow when your iPhone asks.
        </li>
      </ol>
    </div>
  );
}

function usage({
  createdAt,
  usedAt,
}: {
  createdAt: string;
  usedAt: string | null;
}) {
  return usedAt === null
    ? `Created ${shortDate(createdAt)}, not used yet`
    : `Last used ${shortDate(usedAt)}`;
}

export function SendFromIphone() {
  const query = useQuery(sendKeyQueryOptions);
  const create = useCreateSendKey();
  const remove = useRemoveSendKey();

  const [confirming, setConfirming] = useState<'remove' | 'replace'>();

  const key = query.data?.key;
  const pending = create.isPending || remove.isPending;

  const onClose = () => setConfirming(undefined);

  return (
    <section className='flex flex-col gap-2'>
      <SectionHeading>Send to Lab from your iPhone</SectionHeading>
      <p className='text-sm text-muted-foreground'>
        Share text or a link from any app to start a chat with it.
      </p>
      {query.isLoadingError && (
        <CompactLoadError
          onRetry={() => query.refetch()}
          subject='your iPhone key'
        />
      )}
      {query.data && !key && (
        <Button
          className='self-start'
          disabled={pending}
          onClick={() => create.mutate()}
          size='sm'
          variant='outline'
        >
          Create key
        </Button>
      )}
      {key && create.data && <ShortcutSetup secret={create.data.secret} />}
      {key && (
        <ul className='flex flex-col gap-0.5'>
          <SettingRow
            control={
              <div className='flex items-center gap-2'>
                <Button
                  disabled={pending}
                  onClick={() => setConfirming('replace')}
                  size='sm'
                  variant='outline'
                >
                  Replace
                </Button>
                <Button
                  disabled={pending}
                  onClick={() => setConfirming('remove')}
                  size='sm'
                  variant='outline'
                >
                  Remove
                </Button>
              </div>
            }
            description={usage(key)}
            label='iPhone key'
          />
        </ul>
      )}
      <ConfirmDialog
        action='Replace'
        description='Your shortcut will stop working until you paste the new key into it.'
        onConfirm={() => create.mutate()}
        onOpenChange={onClose}
        open={confirming === 'replace'}
        title='Replace your iPhone key?'
      />
      <ConfirmDialog
        action='Remove'
        description='Your shortcut will stop working right away. You can create a new key later.'
        onConfirm={() => remove.mutate()}
        onOpenChange={onClose}
        open={confirming === 'remove'}
        title='Remove your iPhone key?'
      />
    </section>
  );
}

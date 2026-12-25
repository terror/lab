import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { LoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { Dissolve } from '@/components/ui/dissolve';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow, ListSkeleton } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page';
import {
  type TrashItem,
  deleteForever,
  emptyTrash,
  restoreFromTrash,
  trashQueryOptions,
  useTrashAction,
} from '@/lib/data/trash';
import { useMoment } from '@/lib/feel/moment';
import { dissolve } from '@/lib/feel/motion';
import { emptyCopy } from '@/lib/feel/voice';
import { shortDate } from '@/lib/format';
import { conversationTitle } from '@lab/client/chats';
import { useQuery } from '@tanstack/react-query';
import { Ellipsis, Folder, type LucideIcon, MessageSquare } from 'lucide-react';
import {
  AnimatePresence,
  m,
  useIsPresent,
  usePresenceData,
} from 'motion/react';
import { useState } from 'react';

const kinds: Record<
  TrashItem['kind'],
  { icon: LucideIcon; name: (item: TrashItem) => string }
> = {
  conversation: {
    icon: MessageSquare,
    name: ({ title }) => conversationTitle(title),
  },
  project: { icon: Folder, name: ({ title }) => title ?? 'Untitled project' },
};

const MotionListRow = m.create(ListRow);

const gone = { opacity: 0, transition: { duration: 0 } };

function TrashRow({
  busy,
  index,
  item,
}: {
  busy: boolean;
  index: number;
  item: TrashItem;
}) {
  const [confirming, setConfirming] = useState(false);

  const restore = useTrashAction(restoreFromTrash);
  const remove = useTrashAction(deleteForever);

  const present = useIsPresent();
  const emptying = usePresenceData() === true;
  const still = !useMoment('places.dissolve').on;

  const { icon: Icon, name: title } = kinds[item.kind];

  const name = title(item);

  const pending = busy || restore.isPending || remove.isPending;

  const deleting = !remove.isIdle && !remove.isError;

  const exit = (emptied: boolean) => {
    if (still || !(emptied || deleting)) {
      return gone;
    }

    return dissolve(emptied ? index : 0);
  };

  return (
    <MotionListRow
      className='overflow-hidden'
      exit='exit'
      inert={!present}
      variants={{ exit }}
      actions={
        <>
          <Button
            aria-label={`Restore ${name}`}
            disabled={pending}
            onClick={() => restore.mutate(item)}
            size='sm'
            variant='quiet'
          >
            Restore
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton
                label={`Options for ${name}`}
                size='icon-sm'
                tip='Options'
              >
                <Ellipsis aria-hidden='true' />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              <DropdownMenuItem
                disabled={pending}
                onSelect={() => setConfirming(true)}
                variant='destructive'
              >
                Delete forever
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <ConfirmDialog
            action='Delete forever'
            description={`“${name}” will be deleted permanently. This can’t be undone.`}
            onConfirm={() => remove.mutate(item)}
            onOpenChange={setConfirming}
            open={confirming}
            title='Delete forever?'
          />
        </>
      }
    >
      <Dissolve
        active={!present && !still && (emptying || deleting)}
        className='items-center gap-3'
        order={emptying ? index : 0}
      >
        <Icon
          aria-hidden='true'
          className='size-4 shrink-0 text-muted-foreground'
        />
        <span className='flex min-w-0 flex-col'>
          <span className='truncate font-medium'>{name}</span>
          <span className='truncate text-muted-foreground'>
            Deleted {shortDate(item.deletedAt)}
          </span>
        </span>
      </Dissolve>
    </MotionListRow>
  );
}

export function Trash() {
  const trash = useQuery(trashQueryOptions);

  const [confirming, setConfirming] = useState(false);
  const [emptying, setEmptying] = useState(false);
  const [listed, setListed] = useState(false);

  const empty = useTrashAction(emptyTrash);

  const count = trash.data?.length ?? 0;

  if (count > 0 && !listed) {
    setListed(true);
  }

  const emptyState = emptyCopy('trash');

  return (
    <>
      <PageHeader
        actions={
          count > 0 && (
            <Button
              disabled={empty.isPending}
              onClick={() => setConfirming(true)}
              size='sm'
              variant='outline'
            >
              Empty trash
            </Button>
          )
        }
        description='Deleted chats and projects.'
        title='Trash'
      />
      {trash.isPending && <ListSkeleton />}
      {trash.isLoadingError && (
        <LoadError onRetry={() => trash.refetch()} subject='the trash' />
      )}
      {trash.isSuccess && count === 0 && !listed && (
        <EmptyState {...emptyState} />
      )}
      {listed && (
        <ul className='flex flex-col gap-0.5'>
          <AnimatePresence
            custom={emptying}
            initial={false}
            onExitComplete={() => {
              if (count === 0) {
                setListed(false);
                setEmptying(false);
              }
            }}
          >
            {trash.data?.map((item, index) => (
              <TrashRow
                key={`${item.kind}-${item.id}`}
                busy={empty.isPending}
                index={index}
                item={item}
              />
            ))}
          </AnimatePresence>
        </ul>
      )}
      <ConfirmDialog
        action='Delete forever'
        description={`${count} ${count === 1 ? 'item' : 'items'} will be deleted permanently. This can’t be undone.`}
        onConfirm={() => {
          setEmptying(true);
          empty.mutate(undefined, { onError: () => setEmptying(false) });
        }}
        onOpenChange={setConfirming}
        open={confirming}
        title='Empty the trash?'
      />
    </>
  );
}

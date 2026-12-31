import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

const hints = {
  app: 'It may have been deleted with its chat, or the chat isn’t shared with you. Chats you delete wait in the Trash until you restore them.',
  chat: 'It may have been deleted, or it isn’t shared with you. Chats you delete wait in the Trash until you restore them.',
  file: 'It may have been deleted with its chat, or the chat isn’t shared with you. Chats you delete wait in the Trash until you restore them.',
  project:
    'It may have been deleted. Deleted projects wait in the Trash until you restore them.',
};

type Subject = keyof typeof hints;

export function UnavailableNotice({
  action,
  subject,
}: {
  action?: ReactNode;
  subject: Subject;
}) {
  return (
    <EmptyState
      action={action}
      description={hints[subject]}
      title={`This ${subject} isn’t available`}
    />
  );
}

export function Unavailable({ subject }: { subject: Subject }) {
  return (
    <div className='flex flex-1 items-center justify-center px-6'>
      <UnavailableNotice
        action={
          <div className='flex gap-2'>
            <Button asChild size='sm' variant='outline'>
              <Link search={{ section: 'trash' }} to='/settings'>
                Open Trash
              </Link>
            </Button>
            <Button asChild size='sm' variant='quiet'>
              <Link to='/'>New chat</Link>
            </Button>
          </div>
        }
        subject={subject}
      />
    </div>
  );
}

import { CompactLoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { copyWith } from '@/lib/clipboard';
import { signInLinkQueryOptions } from '@/lib/data/people';
import { useQuery } from '@tanstack/react-query';

export function SignInLink({ email }: { email: string }) {
  const link = useQuery(signInLinkQueryOptions(email));

  return (
    <div className='flex flex-col gap-6'>
      <DialogHeader>
        <DialogTitle>Sign-in link</DialogTitle>
        <DialogDescription>
          Send this to {email}. It lets them choose a password, works once and
          lasts 7 days. Any earlier link stops working.
        </DialogDescription>
      </DialogHeader>
      {link.isError ? (
        <CompactLoadError
          onRetry={() => link.refetch()}
          subject='the sign-in link'
        />
      ) : (
        <Input aria-label='Sign-in link' readOnly value={link.data ?? ''} />
      )}
      <DialogFooter>
        <Button
          disabled={!link.data}
          onClick={() => copyWith('Link copied.', link.data ?? '')}
        >
          Copy link
        </Button>
      </DialogFooter>
    </div>
  );
}

export function SignInLinkDialog({
  email,
  onClose,
}: {
  email: string;
  onClose: () => void;
}) {
  return (
    <Dialog onOpenChange={onClose} open>
      <DialogContent className='sm:max-w-md'>
        <SignInLink email={email} />
      </DialogContent>
    </Dialog>
  );
}

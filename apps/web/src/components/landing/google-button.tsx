import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { GoogleLogo } from './google-logo';

export type Entry = { busy: boolean; onSignIn: () => void };

export function GoogleButton({
  busy,
  className,
  onSignIn,
}: Entry & { className?: string }) {
  return (
    <Button
      className={cn('h-12 min-w-62 gap-3 px-5 text-base', className)}
      disabled={busy}
      onClick={onSignIn}
    >
      <GoogleLogo className='size-5' />
      {busy ? 'Opening Google' : 'Continue with Google'}
    </Button>
  );
}

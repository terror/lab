import { Button } from '@/components/ui/button';

import { GoogleLogo } from './google-logo';

export type Entry = { busy: boolean; onSignIn: () => void };

export function GoogleButton({ busy, onSignIn }: Entry) {
  return (
    <Button
      className='h-12 min-w-62 gap-3 px-5 text-base'
      disabled={busy}
      onClick={onSignIn}
    >
      <GoogleLogo className='size-5' />
      {busy ? 'Opening Google' : 'Continue with Google'}
    </Button>
  );
}

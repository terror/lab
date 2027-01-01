import { Button } from '@/components/ui/button';
import { host } from '@/lib/host';

export function AskSignIn() {
  return (
    <main className='p-10'>
      <div className='flex items-center justify-between gap-4 rounded-3xl border bg-card p-4 shadow-xl'>
        <p className='text-sm'>Sign in to Lab to ask from anywhere.</p>
        <Button
          onClick={() => void host.call('ask.open').catch(() => undefined)}
          size='sm'
        >
          Open Lab
        </Button>
      </div>
    </main>
  );
}

import { LoadError } from '@/components/shared/load-error';
import { usePhoneTitle } from '@/lib/native';

export function PageLoadError({
  onRetry,
}: {
  onRetry: () => Promise<unknown>;
}) {
  usePhoneTitle('Lab');

  return (
    <main className='flex min-h-svh items-center justify-center bg-background p-6'>
      <LoadError onRetry={onRetry} subject='Lab' />
    </main>
  );
}

import { LoadError } from '@/components/shared/load-error';
import { UnavailableNotice } from '@/components/shared/unavailable';
import { hasStatus } from '@/lib/data/client';

export function FileLoadError({
  error,
  onRetry,
}: {
  error: Error;
  onRetry: () => Promise<unknown>;
}) {
  if (hasStatus(error, 404)) {
    return <UnavailableNotice subject='file' />;
  }

  return <LoadError onRetry={onRetry} subject='this file' />;
}

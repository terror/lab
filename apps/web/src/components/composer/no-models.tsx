import { CompactLoadError } from '@/components/shared/load-error';
import { modelsQueryOptions } from '@/lib/data/models';
import { useAdmin } from '@/lib/data/profile';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';

export function NoModels() {
  const admin = useAdmin();
  const models = useQuery(modelsQueryOptions);

  if (models.isLoadingError) {
    return (
      <CompactLoadError
        className='mt-2 px-4'
        onRetry={() => models.refetch()}
        subject='models'
      />
    );
  }

  const catalog = models.data?.models;

  if (catalog?.length !== 0) {
    return null;
  }

  const { limited } = models.data ?? {};

  if (!admin) {
    return (
      <p className='mt-2 px-4 text-sm text-muted-foreground'>
        {limited
          ? 'None of the allowed models are connected. Ask the admin to choose one.'
          : 'Lab doesn’t have any models yet. Ask the admin to add a provider.'}
      </p>
    );
  }

  if (limited) {
    return (
      <p className='mt-2 px-4 text-sm text-muted-foreground'>
        None of the allowed models are connected. Choose one in{' '}
        <Link
          className='font-medium text-foreground underline-offset-4 hover:underline'
          search={{ section: 'workspace' }}
          to='/settings'
        >
          Settings → Workspace
        </Link>{' '}
        to start chatting.
      </p>
    );
  }

  return (
    <p className='mt-2 px-4 text-sm text-muted-foreground'>
      Add a model provider in{' '}
      <Link
        className='font-medium text-foreground underline-offset-4 hover:underline'
        search={{ section: 'providers' }}
        to='/settings'
      >
        Settings → Providers
      </Link>{' '}
      to start chatting.
    </p>
  );
}

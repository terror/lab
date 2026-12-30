import { Frame } from '@/components/docs/frame';
import { ProseSkeleton } from '@/components/docs/loading';

export function ChangelogLoading() {
  return (
    <Frame label='Changelog' to='/changelog'>
      <main className='max-w-2xl pt-6 pb-24 md:pt-10'>
        <ProseSkeleton />
      </main>
    </Frame>
  );
}

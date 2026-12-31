import { IconButton } from '@/components/ui/icon-button';
import { WandSparkles, X } from 'lucide-react';

export function ComposerSkill({
  onRemove,
  skill,
}: {
  onRemove: () => void;
  skill: string;
}) {
  return (
    <div className='flex px-4 pt-4'>
      <span className='flex min-w-0 items-center gap-2 rounded-full border py-1 pr-1 pl-3 text-sm'>
        <WandSparkles
          aria-hidden='true'
          className='size-4 shrink-0 text-muted-foreground'
        />
        <span className='truncate'>{skill}</span>
        <IconButton
          className='rounded-full'
          label={`Remove ${skill}`}
          onClick={({ currentTarget }) => {
            currentTarget.form?.querySelector('textarea')?.focus();
            onRemove();
          }}
          size='icon-xs'
        >
          <X aria-hidden='true' />
        </IconButton>
      </span>
    </div>
  );
}

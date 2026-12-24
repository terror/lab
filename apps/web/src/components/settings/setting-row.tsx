import { ListRow } from '@/components/ui/list-row';
import type { ReactNode } from 'react';

export function SettingRow({
  control,
  description,
  htmlFor,
  label,
}: {
  control: ReactNode;
  description?: ReactNode;
  htmlFor?: string;
  label: string;
}) {
  const text = (
    <span className='flex min-w-20 flex-1 flex-col gap-0.5'>
      <span className='font-medium'>{label}</span>
      {description && (
        <span className='text-muted-foreground'>{description}</span>
      )}
    </span>
  );

  if (!htmlFor) {
    return (
      <ListRow
        asChild
        className='pr-1.5 hover:bg-transparent has-[[data-state=open]]:bg-transparent'
      >
        <div className='flex-wrap'>
          {text}
          {control}
        </div>
      </ListRow>
    );
  }

  return (
    <ListRow asChild className='pr-1.5'>
      <label className='flex-wrap' htmlFor={htmlFor}>
        {text}
        {control}
      </label>
    </ListRow>
  );
}

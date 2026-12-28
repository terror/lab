import type { Picker } from '@/components/composer/model-menu';
import { ProviderLogo } from '@/components/shared/provider-logo';
import type { Model } from '@/lib/data/models';

export function ModelLabel({
  menu,
  model,
}: {
  menu: Picker['menu'];
  model: Model;
}) {
  const note = menu.note(model);

  return (
    <>
      <ProviderLogo id={model.maker} name={model.maker} size='sm' />
      <span className='min-w-0 flex-1 truncate'>{model.name}</span>
      {note && (
        <span className='shrink-0 text-xs text-muted-foreground'>{note}</span>
      )}
    </>
  );
}

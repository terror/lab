import type { Model } from '@/lib/data/models';

export function ModelReplaced({ model }: { model: Model | undefined }) {
  if (!model) {
    return null;
  }

  return (
    <output className='mt-2 block px-4 text-sm text-muted-foreground'>
      This chat’s model is no longer available. {model.name} will answer.
    </output>
  );
}

import type { Model } from '@/lib/data/models';

export function ModelReplaced({
  lost,
  model,
}: {
  lost: boolean;
  model: Model | undefined;
}) {
  if (!lost && !model) {
    return null;
  }

  return (
    <output className='mt-2 block px-4 text-sm text-muted-foreground'>
      {lost
        ? 'This chat’s local model is no longer available. Choose another model to continue.'
        : `This chat’s model is no longer available. ${model?.name} will answer.`}
    </output>
  );
}

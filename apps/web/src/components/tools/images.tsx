import { ImageCard } from '@/components/files/image-card';
import { uploadUrl } from '@/lib/data/uploads';
import { ImagePlus } from 'lucide-react';

import { namedTitle, text } from './format';
import type { ToolRenderers, TypedView } from './types';

type View = TypedView<'image_generate'>;

const imageTitle = namedTitle(({ details }: View) => details?.name, {
  named: (name) => name,
  unnamed: 'an image',
});

const titles = {
  create: imageTitle('Creating an image', 'Created'),
  edit: imageTitle('Editing an image', 'Edited'),
};

function mode({ args }: View) {
  return Array.isArray(args.images) && args.images.length > 0
    ? 'edit'
    : 'create';
}

function Generated({ active, details }: View) {
  const uploadId = text(details?.uploadId);

  if (!active && !uploadId) {
    return undefined;
  }

  return (
    <ImageCard
      className='max-h-72'
      frame='aspect-square h-72'
      name={text(details?.name) ?? 'Image'}
      src={uploadId ? uploadUrl(uploadId) : undefined}
    />
  );
}

export const imageRenderers = {
  image_generate: {
    icon: ImagePlus,
    inline: (view) => <Generated {...view} />,
    title: (view) => titles[mode(view)](view),
    yields: 'file',
  },
} satisfies Partial<ToolRenderers>;

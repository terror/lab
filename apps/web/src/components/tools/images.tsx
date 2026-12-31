import { ImageCard } from '@/components/files/image-card';
import { uploadUrl } from '@/lib/data/uploads';
import { readConnectorImages } from '@lab/protocol/details';
import { Image, ImagePlus } from 'lucide-react';

import { namedTitle, text } from './format';
import type { ToolRenderers, ToolView, TypedView } from './types';

type View = TypedView<'image_generate'>;

const imageTitle = namedTitle(
  ({ details }: Pick<View, 'active' | 'details'>) => details?.name,
  { named: (name) => name, unnamed: 'an image' }
);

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

function Shown({ details }: TypedView<'image_show'>) {
  return (
    details && (
      <ImageCard
        className='max-h-72'
        name={details.name}
        src={uploadUrl(details.uploadId)}
      />
    )
  );
}

export function connectorImages({ details }: ToolView) {
  const pictures = readConnectorImages(details).map(({ name, uploadId }) => ({
    name,
    src: uploadUrl(uploadId),
  }));

  if (pictures.length === 0) {
    return undefined;
  }

  return (
    <div className='flex flex-wrap gap-2'>
      {pictures.map(({ name, src }, index) => (
        <ImageCard
          key={src}
          className='max-h-72'
          index={index}
          name={name}
          pictures={pictures}
          src={src}
        />
      ))}
    </div>
  );
}

export const imageRenderers = {
  image_generate: {
    icon: ImagePlus,
    inline: (view) => <Generated {...view} />,
    title: (view) => titles[mode(view)](view),
    work: 'painting',
  },
  image_show: {
    icon: Image,
    inline: (view) => <Shown {...view} />,
    summary: ({ details }) => details?.domain,
    title: imageTitle('Showing an image', 'Showed'),
    work: 'searching',
  },
} satisfies Partial<ToolRenderers>;

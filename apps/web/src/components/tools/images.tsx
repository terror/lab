import { ImageCard } from '@/components/files/image-card';
import { uploadUrl } from '@/lib/data/uploads';
import { readConnectorImages } from '@lab/protocol/details';
import { Image, ImagePlus } from 'lucide-react';

import { text } from './format';
import type { ToolRenderers, ToolView, TypedView } from './types';

type View = TypedView<'image_generate'>;

function edits({ args }: View) {
  return Array.isArray(args.images) && args.images.length > 0;
}

function named({ details }: Pick<View, 'details'>) {
  return text(details?.name) ?? 'an image';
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
    title: {
      done: (view) => `${edits(view) ? 'Edited' : 'Created'} ${named(view)}`,
      running: (view) =>
        edits(view) ? 'Editing an image' : 'Creating an image',
    },
    work: 'painting',
  },
  image_show: {
    icon: Image,
    inline: (view) => <Shown {...view} />,
    summary: ({ details }) => details?.domain,
    title: {
      done: (view) => `Showed ${named(view)}`,
      running: 'Showing an image',
    },
    work: 'searching',
  },
} satisfies Partial<ToolRenderers>;

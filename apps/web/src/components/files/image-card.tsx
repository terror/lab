import { CompactLoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useAfterClose } from '@/components/ui/use-after-close';
import { AnswerActions } from '@/lib/chat/answer-actions';
import { useMoment } from '@/lib/feel/moment';
import { useCloseOnBack } from '@/lib/location';
import { usePhone } from '@/lib/media';
import { cn } from '@/lib/utils';
import { Download, LassoSelect } from 'lucide-react';
import { type ComponentProps, use, useState } from 'react';

import { MarkPicture } from './mark-picture';
import { type Picture, PictureScreen } from './picture-screen';

const box =
  'relative block max-w-full self-start overflow-hidden rounded-card ring-1 ring-foreground/10';

type Source = { frame: string; src?: string } | { frame?: string; src: string };

function PhonePictures(props: ComponentProps<typeof PictureScreen>) {
  useCloseOnBack(props.onClose);

  return <PictureScreen {...props} />;
}

export function ImageCard({
  className,
  frame,
  index = 0,
  name,
  pictures,
  src,
}: Source & {
  className?: string;
  index?: number;
  name: string;
  pictures?: readonly Picture[];
}) {
  const phone = usePhone();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'failed' | 'loaded' | 'loading'>(
    'loading'
  );
  const [marking, setMarking] = useState(false);
  const { onMark } = use(AnswerActions);
  const { afterClose, onCloseAutoFocus } = useAfterClose();
  const loaded = status === 'loaded';
  const develop = useMoment('image.develop', { when: loaded }).on;

  const reserved = frame !== undefined && status === 'loading';

  const frameClass = cn(box, reserved && frame);

  const skeleton = reserved && (
    <Skeleton className='absolute inset-0 h-auto rounded-none' />
  );

  if (src === undefined) {
    return <div className={frameClass}>{skeleton}</div>;
  }

  if (status === 'failed') {
    return (
      <CompactLoadError
        className='justify-start'
        onRetry={async () => setStatus('loading')}
        subject='this image'
      />
    );
  }

  const change = (next: boolean) => {
    setOpen(next);
    setMarking(false);
  };

  const finish =
    onMark &&
    ((picture: string, marked: File) => {
      afterClose(() => onMark(picture, marked));
      change(false);
    });

  return (
    <Dialog onOpenChange={change} open={open}>
      <DialogTrigger aria-label={`Open ${name}`} className={frameClass}>
        {skeleton}
        <img
          alt={name}
          className={cn(
            'block max-w-full object-contain opacity-0 transition-opacity duration-base data-loaded:opacity-100',
            develop && 'motion-safe:animate-develop',
            className
          )}
          data-loaded={loaded || undefined}
          onError={() => setStatus('failed')}
          onLoad={() => setStatus('loaded')}
          src={src}
        />
      </DialogTrigger>
      {open && phone && (
        <PhonePictures
          initial={index}
          onClose={() => setOpen(false)}
          onMark={onMark}
          pictures={pictures ?? [{ name, src }]}
        />
      )}
      {!phone && (
        <DialogContent
          className='sm:max-w-4xl'
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <DialogHeader>
            <DialogTitle className='truncate pr-8'>{name}</DialogTitle>
            <DialogDescription className='sr-only'>
              Full size view of the image
            </DialogDescription>
          </DialogHeader>
          {marking && finish ? (
            <MarkPicture
              name={name}
              onCancel={() => setMarking(false)}
              onMark={finish}
              src={src}
            />
          ) : (
            <>
              <img
                alt={name}
                className='mx-auto max-w-full rounded-card object-contain'
                src={src}
                style={{ maxHeight: '75dvh' }}
              />
              <DialogFooter>
                {finish && (
                  <Button
                    onClick={() => setMarking(true)}
                    type='button'
                    variant='outline'
                  >
                    <LassoSelect aria-hidden='true' />
                    Mark a part
                  </Button>
                )}
                <Button asChild>
                  <a download={name} href={src}>
                    <Download aria-hidden='true' />
                    Download
                  </a>
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}

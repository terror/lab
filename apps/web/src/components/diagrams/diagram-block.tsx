import { CopyAction } from '@/components/shared/copy-action';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { PanZoom } from '@/components/ui/pan-zoom';
import { download } from '@/lib/download';
import { usePageText } from '@/lib/feel/fonts';
import { notifyError } from '@/lib/feel/notify';
import { useDark } from '@/lib/feel/theme';
import { Download, Maximize2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { CustomRendererProps } from 'streamdown';

import { type Drawing, draw, paint } from './draw';

function useDrawing(code: string, ready: boolean) {
  const dark = useDark();
  const { family, size } = usePageText();
  const [drawing, setDrawing] = useState<Drawing | 'failed'>();

  useEffect(() => {
    if (!ready) {
      return undefined;
    }

    let live = true;

    draw(code, { dark, family, size }).then(
      (drawn) => live && setDrawing(drawn),
      () => live && setDrawing('failed')
    );

    return () => {
      live = false;
    };
  }, [code, dark, family, ready, size]);

  return drawing;
}

async function downloadImage(drawing: Drawing) {
  try {
    const { backgroundColor } = getComputedStyle(document.body);

    download('diagram.png', await paint(drawing, backgroundColor));
  } catch {
    notifyError('Couldn’t download the image. Try the SVG instead.');
  }
}

function Actions({ code, drawing }: { code: string; drawing: Drawing }) {
  return (
    <>
      <CopyAction size='icon-sm' text={code} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label='Download' size='icon-sm'>
            <Download aria-hidden='true' />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end'>
          <DropdownMenuItem onSelect={() => void downloadImage(drawing)}>
            PNG image
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() =>
              download(
                'diagram.svg',
                new Blob([drawing.svg], { type: 'image/svg+xml' })
              )
            }
          >
            SVG image
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function Picture({
  drawing: { id, svg },
  name,
}: {
  drawing: Drawing;
  name: string;
}) {
  const html = useMemo(
    () => ({ __html: svg.replaceAll(id, `${id}-${name}`) }),
    [id, name, svg]
  );

  return <div dangerouslySetInnerHTML={html} />;
}

function FullScreen({
  code,
  drawing,
  onClose,
}: {
  code: string;
  drawing: Drawing;
  onClose: () => void;
}) {
  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent
        className='flex flex-col gap-3'
        style={{ height: '90dvh', maxWidth: 'calc(100vw - 2rem)' }}
      >
        <DialogHeader>
          <DialogTitle>Diagram</DialogTitle>
          <DialogDescription className='sr-only'>
            Full screen view of the diagram
          </DialogDescription>
        </DialogHeader>
        <PanZoom
          actions={<Actions code={code} drawing={drawing} />}
          className='min-h-0 flex-1 rounded-card bg-foreground/4'
          content={drawing.size}
          fill
          label='Diagram'
        >
          <Picture drawing={drawing} name='full' />
        </PanZoom>
      </DialogContent>
    </Dialog>
  );
}

export function DiagramBlock({ code, isIncomplete }: CustomRendererProps) {
  const drawing = useDrawing(code, !isIncomplete);
  const [fullScreen, setFullScreen] = useState(false);

  if (drawing === 'failed') {
    return (
      <Card className='my-4 text-sm' variant='inset'>
        <p className='text-muted-foreground'>Couldn’t draw this diagram.</p>
        <pre className='overflow-x-auto font-mono text-xs'>{code}</pre>
      </Card>
    );
  }

  if (!drawing) {
    return (
      <Card className='my-4 text-sm text-muted-foreground' variant='inset'>
        Drawing a diagram
      </Card>
    );
  }

  return (
    <Card className='my-4 gap-0 p-0' variant='inset'>
      <PanZoom
        actions={
          <>
            <Actions code={code} drawing={drawing} />
            <IconButton
              label='Full screen'
              onClick={() => setFullScreen(true)}
              size='icon-sm'
            >
              <Maximize2 aria-hidden='true' />
            </IconButton>
          </>
        }
        className='rounded-card'
        content={drawing.size}
        label='Diagram'
      >
        <Picture drawing={drawing} name='inline' />
      </PanZoom>
      {fullScreen && (
        <FullScreen
          code={code}
          drawing={drawing}
          onClose={() => setFullScreen(false)}
        />
      )}
    </Card>
  );
}

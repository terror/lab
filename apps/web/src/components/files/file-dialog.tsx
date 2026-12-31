import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { uploadUrl } from '@/lib/data/uploads';
import { Download } from 'lucide-react';
import type { ReactNode } from 'react';

export function FileDialog({
  action,
  children,
  name,
  onOpenChange,
  open,
  uploadId,
}: {
  action?: ReactNode;
  children: ReactNode;
  name: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  uploadId: string;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className='sm:max-w-3xl'>
        <DialogHeader>
          <DialogTitle className='truncate pr-8'>{name}</DialogTitle>
        </DialogHeader>
        {children}
        <DialogFooter>
          {action}
          <Button asChild>
            <a download={name} href={uploadUrl(uploadId)}>
              <Download aria-hidden='true' />
              Download
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

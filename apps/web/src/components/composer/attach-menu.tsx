import type { useAttachmentIntake } from '@/components/composer/attachment-intake';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow } from '@/components/ui/list-row';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import type { LibraryItem } from '@/lib/data/library';
import { usePhone } from '@/lib/media';
import {
  LibraryBig,
  type LucideIcon,
  Paperclip,
  Plus,
  SendHorizontal,
} from 'lucide-react';
import { lazy, Suspense, useRef, useState } from 'react';

const LibraryPicker = lazy(async () => ({
  default: (await import('@/components/composer/library-picker')).LibraryPicker,
}));

type Source = { icon: LucideIcon; label: string; run: () => void };

type Background = { disabled: boolean; run: () => void };

function SheetAction({
  disabled,
  icon: Icon,
  label,
  run,
}: Source & { disabled: boolean }) {
  return (
    <ListRow asChild>
      <button
        className='disabled:pointer-events-none disabled:opacity-50'
        disabled={disabled}
        onClick={run}
        type='button'
      >
        <Icon aria-hidden='true' className='size-4 text-muted-foreground' />
        {label}
      </button>
    </ListRow>
  );
}

function SourceMenu({
  background,
  full,
  onCloseAutoFocus,
  sources,
}: {
  background: Background | undefined;
  full: boolean;
  onCloseAutoFocus: (event: Event) => void;
  sources: Source[];
}) {
  const phone = usePhone();
  const [open, setOpen] = useState(false);

  const trigger = (
    <IconButton
      className='rounded-full'
      disabled={full && !background}
      label='Add photos and files'
    >
      <Plus aria-hidden='true' />
    </IconButton>
  );

  const choose = (run: () => void) => () => {
    setOpen(false);
    run();
  };

  if (!phone) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        <DropdownMenuContent
          align='start'
          onCloseAutoFocus={onCloseAutoFocus}
          side='top'
        >
          {sources.map(({ icon: Icon, label, run }) => (
            <DropdownMenuItem key={label} disabled={full} onSelect={run}>
              <Icon aria-hidden='true' />
              {label}
            </DropdownMenuItem>
          ))}
          {background && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={background.disabled}
                onSelect={background.run}
              >
                <SendHorizontal aria-hidden='true' />
                Start in background
                <DropdownMenuShortcut>⌥↵</DropdownMenuShortcut>
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        className='gap-0 rounded-t-dialog'
        onCloseAutoFocus={onCloseAutoFocus}
        showCloseButton={false}
        side='bottom'
      >
        <SheetHeader className='pb-2'>
          <SheetTitle>Add to your message</SheetTitle>
          <SheetDescription className='sr-only'>
            Add photos and files
          </SheetDescription>
        </SheetHeader>
        <ul className='px-4 pb-4'>
          {sources.map(({ icon, label, run }) => (
            <SheetAction
              key={label}
              disabled={full}
              icon={icon}
              label={label}
              run={choose(run)}
            />
          ))}
          {background && (
            <>
              <li aria-hidden='true' className='my-1 h-px bg-border' />
              <SheetAction
                disabled={background.disabled}
                icon={SendHorizontal}
                label='Start in background'
                run={choose(background.run)}
              />
            </>
          )}
        </ul>
      </SheetContent>
    </Sheet>
  );
}

export function AttachMenu({
  background,
  intake,
}: {
  background?: Background;
  intake: ReturnType<typeof useAttachmentIntake>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [picking, setPicking] = useState(false);
  const [pickerOpened, setPickerOpened] = useState(false);
  const openingPicker = useRef(false);

  const openPicker = () => {
    openingPicker.current = true;
    setPickerOpened(true);
    setPicking(true);
  };

  const addFromLibrary = async (items: LibraryItem[]) => {
    await intake.addItems(items);
    setPicking(false);
  };

  return (
    <>
      <input
        className='hidden'
        multiple
        onChange={(event) => {
          void intake.addFiles([...(event.target.files ?? [])]);
          event.target.value = '';
        }}
        ref={input}
        type='file'
      />
      <SourceMenu
        background={background}
        full={intake.room <= 0}
        onCloseAutoFocus={(event) => {
          if (openingPicker.current) {
            openingPicker.current = false;
            event.preventDefault();
          }
        }}
        sources={[
          {
            icon: Paperclip,
            label: 'Add photos and files',
            run: () => input.current?.click(),
          },
          { icon: LibraryBig, label: 'Add from library', run: openPicker },
        ]}
      />
      {pickerOpened && (
        <Suspense fallback={null}>
          <LibraryPicker
            attached={intake.attached}
            limit={intake.room}
            onAdd={addFromLibrary}
            onOpenChange={setPicking}
            open={picking}
          />
        </Suspense>
      )}
    </>
  );
}

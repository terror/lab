import {
  type AttachAction,
  type AttachOptions,
  useAttachActions,
} from '@/components/composer/attach-actions';
import type { useAttachmentIntake } from '@/components/composer/attachment-intake';
import {
  type Picks,
  RecentButtons,
  RecentMenuItems,
  RecentSkeletons,
  useRecents,
} from '@/components/composer/recent-files';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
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
import { lazyPage } from '@/lib/lazy-page';
import { usePhone } from '@/lib/media';
import {
  Camera,
  File,
  Images,
  type LucideIcon,
  Paperclip,
  Plus,
} from 'lucide-react';
import {
  type ComponentProps,
  Fragment,
  Suspense,
  useRef,
  useState,
} from 'react';

const LibraryPicker = lazyPage(
  () => import('@/components/composer/library-picker'),
  'LibraryPicker'
);

type Upload = { accept?: string; camera?: boolean };

type MenuProps = {
  onChoose: (action: AttachAction) => void;
  onCloseAutoFocus: (event: Event) => void;
  onOpenChange: (open: boolean) => void;
  onUpload: (upload: Upload) => void;
  open: boolean;
  options: AttachOptions;
  picks: Picks;
};

function MenuButton(props: ComponentProps<'button'>) {
  return (
    <IconButton className='rounded-full' label='Add to your message' {...props}>
      <Plus aria-hidden='true' />
    </IconButton>
  );
}

function MenuRecents({ picks }: { picks: Picks }) {
  const { loading, recents } = useRecents(picks);

  if (loading) {
    return <RecentSkeletons className='p-1.5 pb-2' />;
  }

  return recents.length > 0 && <RecentMenuItems recents={recents} />;
}

function MenuActions({
  onChoose,
  options,
}: Pick<MenuProps, 'onChoose' | 'options'>) {
  return useAttachActions(options).map(({ actions, id, label }, index) => (
    <Fragment key={id}>
      {index > 0 && <DropdownMenuSeparator />}
      <DropdownMenuGroup aria-label={label}>
        {label && <DropdownMenuLabel>{label}</DropdownMenuLabel>}
        {actions.map((action) => (
          <DropdownMenuItem
            key={action.label}
            disabled={action.disabled}
            onSelect={() => onChoose(action)}
          >
            <action.icon aria-hidden='true' />
            {action.label}
            {action.shortcut && (
              <DropdownMenuShortcut>{action.shortcut}</DropdownMenuShortcut>
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
    </Fragment>
  ));
}

function AttachDropdown({
  onChoose,
  onCloseAutoFocus,
  onOpenChange,
  onUpload,
  open,
  options,
  picks,
}: MenuProps) {
  return (
    <DropdownMenu onOpenChange={onOpenChange} open={open}>
      <DropdownMenuTrigger asChild>
        <MenuButton />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align='start'
        className='w-76'
        onCloseAutoFocus={onCloseAutoFocus}
        side='top'
      >
        <MenuRecents picks={picks} />
        <DropdownMenuItem disabled={picks.full} onSelect={() => onUpload({})}>
          <Paperclip aria-hidden='true' />
          Add photos and files
        </DropdownMenuItem>
        <MenuActions onChoose={onChoose} options={options} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SheetActions({
  onChoose,
  options,
}: Pick<MenuProps, 'onChoose' | 'options'>) {
  return useAttachActions(options).map(({ actions, id }, index) => (
    <Fragment key={id}>
      {index > 0 && <li aria-hidden='true' className='my-1 h-px bg-border' />}
      {actions.map((action) => (
        <ListRow key={action.label} asChild>
          <button
            className='disabled:pointer-events-none disabled:opacity-50'
            disabled={action.disabled}
            onClick={() => onChoose(action)}
            type='button'
          >
            <action.icon
              aria-hidden='true'
              className='size-4 text-muted-foreground'
            />
            {action.label}
          </button>
        </ListRow>
      ))}
    </Fragment>
  ));
}

const uploads: { icon: LucideIcon; label: string; upload: Upload }[] = [
  {
    icon: Camera,
    label: 'Camera',
    upload: { accept: 'image/*', camera: true },
  },
  { icon: Images, label: 'Photos', upload: { accept: 'image/*' } },
  { icon: File, label: 'Files', upload: {} },
];

function SheetRecents({ picks }: { picks: Picks }) {
  const { loading, recents } = useRecents(picks);

  if (loading) {
    return <RecentSkeletons className='px-4 pt-3 pb-2' />;
  }

  return recents.length > 0 && <RecentButtons recents={recents} />;
}

function AttachSheetBody({
  onChoose,
  onOpenChange,
  onUpload,
  options,
  picks,
}: Omit<MenuProps, 'onCloseAutoFocus' | 'open'>) {
  return (
    <>
      <SheetHeader className='flex-row items-center justify-between pt-2 pb-2'>
        <SheetTitle>Add to your message</SheetTitle>
        <SheetDescription className='sr-only'>
          Add photos and files
        </SheetDescription>
        <Button
          className='-mr-2 h-11'
          onClick={() => onOpenChange(false)}
          type='button'
          variant='ghost'
        >
          Done
        </Button>
      </SheetHeader>
      <div className='grid grid-cols-3 gap-2 px-4'>
        {uploads.map(({ icon: Icon, label, upload }) => (
          <Button
            key={label}
            className='h-20 flex-col gap-2 rounded-xl'
            disabled={picks.full}
            onClick={() => {
              onOpenChange(false);
              onUpload(upload);
            }}
            type='button'
            variant='secondary'
          >
            <Icon aria-hidden='true' className='size-5' />
            {label}
          </Button>
        ))}
      </div>
      <SheetRecents picks={picks} />
      <ul className='px-4 pt-1 pb-4'>
        <SheetActions
          onChoose={(action) => {
            onOpenChange(false);
            onChoose(action);
          }}
          options={options}
        />
      </ul>
    </>
  );
}

function AttachSheet({ onCloseAutoFocus, open, ...props }: MenuProps) {
  return (
    <Sheet onOpenChange={props.onOpenChange} open={open}>
      <SheetTrigger asChild>
        <MenuButton />
      </SheetTrigger>
      <SheetContent
        className='gap-0 rounded-t-dialog'
        onCloseAutoFocus={onCloseAutoFocus}
        showCloseButton={false}
        side='bottom'
      >
        <AttachSheetBody {...props} />
      </SheetContent>
    </Sheet>
  );
}

export function AttachMenu({
  intake,
  ...options
}: Omit<AttachOptions, 'full' | 'onLibrary'> & {
  intake: ReturnType<typeof useAttachmentIntake>;
}) {
  const phone = usePhone();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [toggled, setToggled] = useState<LibraryItem[]>([]);
  const [picker, setPicker] = useState<'closed' | 'open' | 'unloaded'>(
    'unloaded'
  );
  const afterClose = useRef<() => void>(undefined);

  const upload = ({ accept = '', camera = false }: Upload) => {
    if (!input.current) {
      return;
    }

    input.current.accept = accept;

    if (camera) {
      input.current.setAttribute('capture', 'environment');
    } else {
      input.current.removeAttribute('capture');
    }

    input.current.click();
  };

  const openPicker = () => {
    afterClose.current = () => undefined;
    setPicker('open');
  };

  const choose = ({ run, when }: AttachAction) => {
    if (when === 'closed') {
      afterClose.current = run;
      return;
    }

    run();
  };

  const addFromLibrary = (items: LibraryItem[]) => {
    setPicker('closed');
    void intake.addItems(items);
  };

  const isToggled = (id: number) => toggled.some((item) => item.id === id);

  const added = toggled.filter(({ id }) => !intake.chosen.has(id)).length;

  const full = intake.room - added <= 0;

  const picks = {
    full,
    isChosen: (id: number) => intake.chosen.has(id) !== isToggled(id),
    toggle: (item: LibraryItem) =>
      setToggled(
        isToggled(item.id)
          ? toggled.filter(({ id }) => id !== item.id)
          : [...toggled, item]
      ),
  };

  const changeOpen = (next: boolean) => {
    setOpen(next);

    if (!next) {
      intake.toggleItems(toggled);
      setToggled([]);
    }
  };

  const Menu = phone ? AttachSheet : AttachDropdown;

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
      <Menu
        onChoose={choose}
        onCloseAutoFocus={(event) => {
          const next = afterClose.current;

          if (next) {
            afterClose.current = undefined;
            event.preventDefault();
            next();
          }
        }}
        onOpenChange={changeOpen}
        onUpload={upload}
        open={open}
        options={{ ...options, full, onLibrary: openPicker }}
        picks={picks}
      />
      {picker !== 'unloaded' && (
        <Suspense fallback={null}>
          <LibraryPicker
            attached={intake.attached}
            limit={intake.room}
            onAdd={addFromLibrary}
            onOpenChange={(next) => setPicker(next ? 'open' : 'closed')}
            open={picker === 'open'}
          />
        </Suspense>
      )}
    </>
  );
}

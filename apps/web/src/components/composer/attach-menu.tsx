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
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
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
import { useStarters } from '@/lib/data/capabilities';
import type { LibraryItem } from '@/lib/data/library';
import { skillsQueryOptions } from '@/lib/data/skills';
import { lazyPage } from '@/lib/lazy-page';
import { usePhone } from '@/lib/media';
import { useQuery } from '@tanstack/react-query';
import {
  Camera,
  File,
  Images,
  LibraryBig,
  type LucideIcon,
  Paperclip,
  Plus,
  SendHorizontal,
  WandSparkles,
} from 'lucide-react';
import { Suspense, useRef, useState } from 'react';

const LibraryPicker = lazyPage(
  () => import('@/components/composer/library-picker'),
  'LibraryPicker'
);

type Action = { icon: LucideIcon; label: string; run: () => void };

type Background = { disabled: boolean; run: () => void };

type Upload = { accept?: string; camera?: boolean };

type MenuProps = {
  background: Background | undefined;
  full: boolean;
  onCloseAutoFocus: (event: Event) => void;
  onLibrary: () => void;
  onOpenChange: (open: boolean) => void;
  onSkill: ((name: string) => void) | undefined;
  onStarter: ((prompt: string) => void) | undefined;
  onUpload: (upload: Upload) => void;
  open: boolean;
  picks: Picks;
};

function MenuButton(props: { disabled: boolean }) {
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

function MenuSkills({ onSkill }: { onSkill: (name: string) => void }) {
  const { data } = useQuery(skillsQueryOptions);

  if (!data?.skills.length) {
    return null;
  }

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <WandSparkles aria-hidden='true' />
        Use a skill
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className='max-h-80 max-w-76 overflow-y-auto'>
        {data.skills.map(({ id, name }) => (
          <DropdownMenuItem key={id} onSelect={() => onSkill(name)}>
            <span className='truncate'>{name}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function MenuStarters({ onStarter }: { onStarter: (prompt: string) => void }) {
  const starters = useStarters();

  if (starters.length === 0) {
    return null;
  }

  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuGroup aria-label='Try'>
        <DropdownMenuLabel>Try</DropdownMenuLabel>
        {starters.map(({ icon: Icon, label, prompt }) => (
          <DropdownMenuItem key={label} onSelect={() => onStarter(prompt)}>
            <Icon aria-hidden='true' />
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
    </>
  );
}

function AttachDropdown({
  background,
  full,
  onCloseAutoFocus,
  onLibrary,
  onOpenChange,
  onSkill,
  onStarter,
  onUpload,
  open,
  picks,
}: MenuProps) {
  return (
    <DropdownMenu onOpenChange={onOpenChange} open={open}>
      <DropdownMenuTrigger asChild>
        <MenuButton disabled={full && !background && !onSkill} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align='start'
        className='w-76'
        onCloseAutoFocus={onCloseAutoFocus}
        side='top'
      >
        <MenuRecents picks={picks} />
        <DropdownMenuItem disabled={full} onSelect={() => onUpload({})}>
          <Paperclip aria-hidden='true' />
          Add photos and files
        </DropdownMenuItem>
        <DropdownMenuItem disabled={full} onSelect={onLibrary}>
          <LibraryBig aria-hidden='true' />
          Add from library
        </DropdownMenuItem>
        {onSkill && <MenuSkills onSkill={onSkill} />}
        {onStarter && <MenuStarters onStarter={onStarter} />}
        {background && !onStarter && (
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

function SheetAction({
  disabled = false,
  icon: Icon,
  label,
  run,
}: Action & { disabled?: boolean }) {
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

const uploads: { icon: LucideIcon; label: string; upload: Upload }[] = [
  {
    icon: Camera,
    label: 'Camera',
    upload: { accept: 'image/*', camera: true },
  },
  { icon: Images, label: 'Photos', upload: { accept: 'image/*' } },
  { icon: File, label: 'Files', upload: {} },
];

const divider = <li aria-hidden='true' className='my-1 h-px bg-border' />;

function SheetRecents({ picks }: { picks: Picks }) {
  const { loading, recents } = useRecents(picks);

  if (loading) {
    return <RecentSkeletons className='px-4 pt-3 pb-2' />;
  }

  return recents.length > 0 && <RecentButtons recents={recents} />;
}

function SheetStarters({ onStarter }: { onStarter: (prompt: string) => void }) {
  const starters = useStarters();

  return (
    <>
      {starters.length > 0 && divider}
      {starters.map(({ prompt, ...starter }) => (
        <SheetAction
          key={starter.label}
          {...starter}
          run={() => onStarter(prompt)}
        />
      ))}
    </>
  );
}

function SheetSkills({
  onBack,
  onSkill,
}: {
  onBack: () => void;
  onSkill: (name: string) => void;
}) {
  const { data } = useQuery(skillsQueryOptions);

  return (
    <>
      <AttachSheetHeader
        action='Back'
        description='Pick a skill for this message'
        onAction={onBack}
        title='Use a skill'
      />
      <ul className='max-h-80 overflow-y-auto px-4 pt-1 pb-4'>
        {data?.skills.map(({ id, name }) => (
          <SheetAction
            key={id}
            icon={WandSparkles}
            label={name}
            run={() => onSkill(name)}
          />
        ))}
      </ul>
    </>
  );
}

function AttachSheetHeader({
  action,
  description,
  onAction,
  title,
}: {
  action: string;
  description: string;
  onAction: () => void;
  title: string;
}) {
  return (
    <SheetHeader className='flex-row items-center justify-between pt-2 pb-2'>
      <SheetTitle>{title}</SheetTitle>
      <SheetDescription className='sr-only'>{description}</SheetDescription>
      <Button
        className='-mr-2 h-11'
        onClick={onAction}
        type='button'
        variant='ghost'
      >
        {action}
      </Button>
    </SheetHeader>
  );
}

function AttachSheetBody({
  background,
  full,
  onLibrary,
  onOpenChange,
  onSkill,
  onStarter,
  onUpload,
  picks,
}: Omit<MenuProps, 'onCloseAutoFocus' | 'open'>) {
  const { data } = useQuery({
    ...skillsQueryOptions,
    enabled: onSkill !== undefined,
  });

  const [choosing, setChoosing] = useState(false);

  const choose = (run: () => void) => () => {
    onOpenChange(false);
    run();
  };

  if (choosing && onSkill) {
    return (
      <SheetSkills
        onBack={() => setChoosing(false)}
        onSkill={(name) => choose(() => onSkill(name))()}
      />
    );
  }

  return (
    <>
      <AttachSheetHeader
        action='Done'
        description='Add photos and files'
        onAction={() => onOpenChange(false)}
        title='Add to your message'
      />
      <div className='grid grid-cols-3 gap-2 px-4'>
        {uploads.map(({ icon: Icon, label, upload }) => (
          <Button
            key={label}
            className='h-20 flex-col gap-2 rounded-xl'
            disabled={full}
            onClick={choose(() => onUpload(upload))}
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
        <SheetAction
          disabled={full}
          icon={LibraryBig}
          label='Add from library'
          run={choose(onLibrary)}
        />
        {onSkill && data && data.skills.length > 0 && (
          <SheetAction
            icon={WandSparkles}
            label='Use a skill'
            run={() => setChoosing(true)}
          />
        )}
        {onStarter && (
          <SheetStarters
            onStarter={(prompt) => choose(() => onStarter(prompt))()}
          />
        )}
        {background && !onStarter && (
          <>
            {divider}
            <SheetAction
              disabled={background.disabled}
              icon={SendHorizontal}
              label='Start in background'
              run={choose(background.run)}
            />
          </>
        )}
      </ul>
    </>
  );
}

function AttachSheet({ onCloseAutoFocus, open, ...props }: MenuProps) {
  const { background, full, onOpenChange, onSkill } = props;

  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetTrigger asChild>
        <MenuButton disabled={full && !background && !onSkill} />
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
  background,
  intake,
  onSkill,
  onStarter,
}: {
  background?: Background;
  intake: ReturnType<typeof useAttachmentIntake>;
  onSkill?: (name: string) => void;
  onStarter?: (prompt: string) => void;
}) {
  const phone = usePhone();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [toggled, setToggled] = useState<LibraryItem[]>([]);
  const [picking, setPicking] = useState(false);
  const [pickerOpened, setPickerOpened] = useState(false);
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
    setPickerOpened(true);
    setPicking(true);
  };

  const addFromLibrary = (items: LibraryItem[]) => {
    setPicking(false);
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
        background={background}
        full={full}
        onCloseAutoFocus={(event) => {
          const next = afterClose.current;

          if (next) {
            afterClose.current = undefined;
            event.preventDefault();
            next();
          }
        }}
        onLibrary={openPicker}
        onOpenChange={changeOpen}
        onSkill={
          onSkill &&
          ((name) => {
            afterClose.current = () => onSkill(name);
          })
        }
        onStarter={
          onStarter &&
          ((prompt) => {
            afterClose.current = () => onStarter(prompt);
          })
        }
        onUpload={upload}
        open={open}
        picks={picks}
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

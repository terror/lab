import { ProjectFiles } from '@/components/projects/project-files';
import { ProjectFlask } from '@/components/projects/project-flask';
import { ProjectInstructions } from '@/components/projects/project-instructions';
import { ProjectMemories } from '@/components/projects/project-memories';
import { ProjectMenu } from '@/components/projects/project-menu';
import { ErrorMessage } from '@/components/shared/error-message';
import { Button, buttonVariants } from '@/components/ui/button';
import type { FlaskPart } from '@/components/ui/flask';
import { PageHeader } from '@/components/ui/page';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { useAddProjectFiles } from '@/lib/data/project-files';
import type { ListedProject } from '@/lib/data/projects';
import { plural } from '@/lib/format';
import { usePhone } from '@/lib/media';
import { assertNever } from '@lab/server/assert';
import { Fragment, useRef, useState } from 'react';

const sections: Record<FlaskPart, { description: string; title: string }> = {
  files: {
    description: 'Lab can read these in every chat in',
    title: 'Files',
  },
  instructions: {
    description: 'Lab follows these in every chat in',
    title: 'Instructions',
  },
  memories: {
    description: 'Lab adds these as you chat, and keeps them in mind in',
    title: 'Memories',
  },
};

function knowledge({ files, instructions, memories }: ListedProject) {
  const instructed = instructions.trim() !== '';

  const items: { known: boolean; label: string; part: FlaskPart }[] = [
    {
      known: instructed,
      label: instructed ? 'Instructions' : 'Add instructions',
      part: 'instructions',
    },
    {
      known: files > 0,
      label: files > 0 ? plural(files, 'file') : 'Add files',
      part: 'files',
    },
    {
      known: memories > 0,
      label: memories === 1 ? '1 memory' : `${memories} memories`,
      part: 'memories',
    },
  ];

  return [
    ...items.filter(({ known }) => known),
    ...items.filter(({ known, part }) => !known && part !== 'memories'),
  ];
}

function Section({
  onAdd,
  onClose,
  part,
  project,
  uploads,
}: {
  onAdd: () => void;
  onClose: () => void;
  part: FlaskPart;
  project: ListedProject;
  uploads: ReturnType<typeof useAddProjectFiles>;
}) {
  switch (part) {
    case 'files':
      return (
        <>
          <ProjectFiles
            adding={uploads.isPending}
            onAdd={onAdd}
            projectId={project.id}
          />
          {uploads.errors.map((message) => (
            <ErrorMessage key={message}>{message}</ErrorMessage>
          ))}
        </>
      );
    case 'instructions':
      return <ProjectInstructions onClose={onClose} project={project} />;
    case 'memories':
      return <ProjectMemories projectId={project.id} />;
    default:
      return assertNever(part);
  }
}

export function ProjectHeader({
  onRename,
  project,
  uploads,
}: {
  onRename: () => void;
  project: ListedProject;
  uploads: ReturnType<typeof useAddProjectFiles>;
}) {
  const phone = usePhone();
  const input = useRef<HTMLInputElement>(null);

  const [lit, setLit] = useState<FlaskPart>();
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<FlaskPart>('instructions');

  const { description, title } = sections[section];

  const pick = () => input.current?.click();

  const show = (part: FlaskPart) => {
    setSection(part);
    setOpen(true);
  };

  return (
    <div className='flex flex-col'>
      <PageHeader
        actions={
          <ProjectMenu
            className={buttonVariants({ size: 'icon', variant: 'quiet' })}
            onRename={onRename}
            project={project}
          />
        }
        description={
          <span className='flex flex-wrap items-center gap-x-1.5 gap-y-1'>
            {knowledge(project).map(({ known, label, part }, index) => (
              <Fragment key={part}>
                {index > 0 && <span aria-hidden='true'>·</span>}
                <Button
                  className='h-auto p-0 font-normal text-muted-foreground hover:text-foreground'
                  disabled={part === 'files' && uploads.isPending}
                  onBlur={() => setLit(undefined)}
                  onClick={() =>
                    part === 'files' && !known ? pick() : show(part)
                  }
                  onFocus={() => setLit(known ? part : undefined)}
                  onPointerEnter={() => setLit(known ? part : undefined)}
                  onPointerLeave={() => setLit(undefined)}
                  type='button'
                  variant='link'
                >
                  {part === 'files' && uploads.isPending
                    ? 'Adding files…'
                    : label}
                </Button>
              </Fragment>
            ))}
          </span>
        }
        title={
          <span className='flex items-center gap-3'>
            <ProjectFlask className='size-7' lit={lit} project={project} />
            <span className='min-w-0 wrap-anywhere'>{project.name}</span>
          </span>
        }
      />
      {uploads.errors.map((message) => (
        <ErrorMessage key={message}>{message}</ErrorMessage>
      ))}
      <input
        aria-label='Project files'
        className='hidden'
        multiple
        onChange={(event) => {
          const chosen = [...(event.target.files ?? [])];

          if (chosen.length > 0) {
            uploads.add(chosen);
          }

          event.target.value = '';
        }}
        ref={input}
        type='file'
      />
      <Sheet onOpenChange={setOpen} open={open}>
        <SheetContent
          className={
            phone
              ? 'max-h-4/5 gap-0 overflow-y-auto rounded-t-dialog'
              : 'gap-0 overflow-y-auto'
          }
          onInteractOutside={(event) => {
            if (
              event.target instanceof Element &&
              event.target.closest('[data-sonner-toaster]')
            ) {
              event.preventDefault();
            }
          }}
          side={phone ? 'bottom' : 'right'}
        >
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>
              {description} {project.name}.
            </SheetDescription>
          </SheetHeader>
          <div className='flex flex-col gap-4 px-4 pb-4'>
            <Section
              onAdd={pick}
              onClose={() => setOpen(false)}
              part={section}
              project={project}
              uploads={uploads}
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

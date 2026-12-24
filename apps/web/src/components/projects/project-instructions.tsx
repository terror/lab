import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field';
import { SectionHeading } from '@/components/ui/section-heading';
import { Textarea } from '@/components/ui/textarea';
import {
  type Project,
  updateProject,
  useProjectSave,
} from '@/lib/data/projects';
import { cn } from '@/lib/utils';
import { PROJECT_INSTRUCTIONS_LENGTH } from '@lab/server/lengths';
import { type SubmitEvent, useId, useState } from 'react';

function InstructionsForm({
  onClose,
  project,
}: {
  onClose: () => void;
  project: Project;
}) {
  const [instructions, setInstructions] = useState(project.instructions);

  const save = useProjectSave(updateProject);

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    save.mutate({ id: project.id, instructions }, { onSuccess: onClose });
  };

  return (
    <form
      aria-label='Instructions'
      className='flex flex-col gap-6'
      onSubmit={onSubmit}
    >
      <DialogHeader>
        <DialogTitle>Instructions</DialogTitle>
        <DialogDescription>
          Lab follows these in every chat in {project.name}.
        </DialogDescription>
      </DialogHeader>
      <Textarea
        aria-label='Instructions'
        autoComplete='off'
        className='max-h-80 min-h-40'
        data-1p-ignore
        maxLength={PROJECT_INSTRUCTIONS_LENGTH}
        onChange={(event) => setInstructions(event.target.value)}
        placeholder='Use a friendly tone and keep answers short.'
        value={instructions}
      />
      {save.error && <FieldError>{save.error.message}</FieldError>}
      <DialogFooter>
        <Button onClick={onClose} type='button' variant='ghost'>
          Cancel
        </Button>
        <Button disabled={save.isPending} type='submit'>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ProjectInstructions({ project }: { project: Project }) {
  const [open, setOpen] = useState(false);
  const preview = useId();

  const instructions = project.instructions.trim();

  return (
    <>
      <section className='flex flex-col gap-1'>
        <SectionHeading
          actions={
            <Button
              aria-describedby={preview}
              aria-label='Edit instructions'
              onClick={() => setOpen(true)}
              size='sm'
              variant='quiet'
            >
              Edit
            </Button>
          }
        >
          Instructions
        </SectionHeading>
        <p
          className={cn(
            'line-clamp-6 text-sm wrap-anywhere whitespace-pre-line',
            !instructions && 'text-muted-foreground'
          )}
          id={preview}
        >
          {instructions || 'Tell Lab how to respond in this project.'}
        </p>
      </section>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className='sm:max-w-lg'>
          {open && (
            <InstructionsForm
              onClose={() => setOpen(false)}
              project={project}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

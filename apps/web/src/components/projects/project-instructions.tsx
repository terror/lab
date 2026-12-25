import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import {
  type Project,
  updateProject,
  useProjectSave,
} from '@/lib/data/projects';
import { useFormDraft } from '@/lib/form-draft';
import { PROJECT_INSTRUCTIONS_LENGTH } from '@lab/server/lengths';
import type { SubmitEvent } from 'react';
import { z } from 'zod';

const draftSchema = z.string().optional();

export function ProjectInstructions({
  onClose,
  project,
}: {
  onClose: () => void;
  project: Project;
}) {
  const {
    discard,
    setValue: setInstructions,
    settle,
    value: instructions,
  } = useFormDraft(
    `project-instructions:${project.id}`,
    draftSchema,
    project.instructions
  );

  const save = useProjectSave(updateProject);

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    save.mutate(
      { id: project.id, instructions },
      {
        onSuccess: () => {
          settle(instructions);
          onClose();
        },
      }
    );
  };

  const onCancel = () => {
    discard();
    onClose();
  };

  return (
    <form
      aria-label='Instructions'
      className='flex flex-col gap-4'
      onSubmit={onSubmit}
    >
      <Textarea
        aria-label='Instructions'
        autoComplete='off'
        className='max-h-96 min-h-40'
        data-1p-ignore
        maxLength={PROJECT_INSTRUCTIONS_LENGTH}
        onChange={(event) => setInstructions(event.target.value)}
        placeholder='Use a friendly tone and keep answers short.'
        value={instructions}
      />
      {save.error && <FieldError>{save.error.message}</FieldError>}
      <div className='flex justify-end gap-2'>
        <Button onClick={onCancel} type='button' variant='ghost'>
          Cancel
        </Button>
        <Button disabled={save.isPending} type='submit'>
          Save
        </Button>
      </div>
    </form>
  );
}

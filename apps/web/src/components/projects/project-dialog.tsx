import { DialogForm } from '@/components/shared/dialog-form';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useOneAtATime } from '@/lib/data/mutations';
import {
  type Project,
  createProject,
  updateProject,
  useProjectSave,
} from '@/lib/data/projects';
import { assertNever } from '@lab/protocol/assert';
import { PROJECT_NAME_LENGTH } from '@lab/protocol/lengths';
import { useState } from 'react';

export type ProjectEditing =
  | { kind: 'new' }
  | { kind: 'rename'; project: Project };

const copy = {
  new: { action: 'Create', title: 'New project' },
  rename: { action: 'Save', title: 'Rename project' },
};

function ProjectForm({
  editing,
  onClose,
  onCreated,
}: {
  editing: ProjectEditing;
  onClose: () => void;
  onCreated?: (project: Project) => void;
}) {
  const [name, setName] = useState(
    editing.kind === 'rename' ? editing.project.name : ''
  );

  const create = useOneAtATime(useProjectSave(createProject));
  const rename = useProjectSave(updateProject);

  const save = editing.kind === 'rename' ? rename : create;

  const onSubmit = () => {
    switch (editing.kind) {
      case 'new':
        create.mutate(name, {
          onSuccess: (project) => {
            onClose();
            onCreated?.(project);
          },
        });
        break;
      case 'rename':
        rename.mutate({ id: editing.project.id, name }, { onSuccess: onClose });
        break;
      default:
        assertNever(editing);
    }
  };

  return (
    <DialogForm
      action={copy[editing.kind].action}
      description='Projects keep related chats together.'
      label='Project'
      onCancel={onClose}
      onSubmit={onSubmit}
      ready={Boolean(name.trim()) && !save.isPending}
      title={copy[editing.kind].title}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor='project-name'>Name</FieldLabel>
          <Input
            autoComplete='off'
            data-1p-ignore
            id='project-name'
            maxLength={PROJECT_NAME_LENGTH}
            onChange={(event) => setName(event.target.value)}
            value={name}
          />
        </Field>
      </FieldGroup>
    </DialogForm>
  );
}

export function ProjectDialog({
  editing,
  onClose,
  onCreated,
}: {
  editing: ProjectEditing | undefined;
  onClose: () => void;
  onCreated?: (project: Project) => void;
}) {
  return (
    <Dialog onOpenChange={onClose} open={!!editing}>
      <DialogContent className='sm:max-w-md'>
        {editing && (
          <ProjectForm
            key={editing.kind === 'rename' ? editing.project.id : 'new'}
            editing={editing}
            onClose={onClose}
            onCreated={onCreated}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

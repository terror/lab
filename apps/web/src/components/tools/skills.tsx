import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { WandSparkles } from 'lucide-react';

import { declined, namedTitle, text } from './format';
import { PreviewPassage, SettingsLink } from './previews';
import type { ToolRenderers, TypedView } from './types';

type View = TypedView<
  'skill_create' | 'skill_delete' | 'skill_read' | 'skill_update'
>;

const manageSkills = (
  <SettingsLink section='skills'>Manage skills</SettingsLink>
);

function SkillCard({
  deleted = false,
  details,
}: {
  deleted?: boolean;
  details: View['details'];
}) {
  const name = text(details?.name);

  const description = text(details?.description);

  if (!name) {
    return undefined;
  }

  return (
    <Card
      className={cn(
        'gap-0.5 text-sm',
        deleted && 'text-muted-foreground line-through'
      )}
      variant='inset'
    >
      <span className='font-medium'>{name}</span>
      {description && (
        <span className='text-muted-foreground'>{description}</span>
      )}
    </Card>
  );
}

const skillTitle = namedTitle(({ details }: View) => details?.name, {
  named: (name) => `the “${name}” skill`,
  unnamed: 'a skill',
});

export const skillRenderers = {
  skill_create: {
    actions: manageSkills,
    icon: WandSparkles,
    preview: ({ details }) => <SkillCard details={details} />,
    title: declined(
      skillTitle('Creating a skill', 'Created'),
      'Didn’t save a skill'
    ),
  },
  skill_delete: {
    actions: manageSkills,
    icon: WandSparkles,
    preview: ({ details }) => <SkillCard deleted details={details} />,
    title: declined(
      skillTitle('Deleting a skill', 'Deleted'),
      'Didn’t delete a skill'
    ),
  },
  skill_read: {
    actions: manageSkills,
    icon: WandSparkles,
    preview: ({ details }) => {
      const instructions = text(details?.instructions);

      return instructions ? (
        <PreviewPassage>{instructions}</PreviewPassage>
      ) : undefined;
    },
    title: skillTitle('Reading a skill', 'Read'),
  },
  skill_update: {
    actions: manageSkills,
    icon: WandSparkles,
    preview: ({ details }) => <SkillCard details={details} />,
    title: declined(
      skillTitle('Updating a skill', 'Updated'),
      'Didn’t change a skill'
    ),
  },
} satisfies Partial<ToolRenderers>;

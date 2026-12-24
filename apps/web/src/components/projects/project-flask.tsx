import { Flask, type FlaskPart } from '@/components/ui/flask';
import type { ListedProject } from '@/lib/data/projects';

export function ProjectFlask({
  className,
  lit,
  project: { files, instructions, memories },
}: {
  className?: string;
  lit?: FlaskPart;
  project: ListedProject;
}) {
  return (
    <Flask
      className={className}
      contents={{
        files: files > 0,
        instructions: instructions.trim() !== '',
        memories: memories > 0,
      }}
      lit={lit}
    />
  );
}

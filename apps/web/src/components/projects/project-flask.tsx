import { Flask } from '@/components/ui/flask';
import type { ListedProject } from '@/lib/data/projects';

export function ProjectFlask({
  className,
  project: { files, instructions, memories },
}: {
  className?: string;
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
    />
  );
}

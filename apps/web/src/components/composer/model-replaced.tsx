import type { AnsweringModel } from '@/lib/data/models';
import { assertNever } from '@lab/protocol/assert';

function explanation(answering: AnsweringModel) {
  switch (answering.kind) {
    case 'chosen':
      return undefined;
    case 'lost':
      return 'This chat’s local model is no longer available. Choose another model to continue.';
    case 'replaced':
      return `This chat’s model is no longer available. ${answering.replacement.name} will answer.`;
    default:
      return assertNever(answering);
  }
}

export function ModelReplaced({ answering }: { answering: AnsweringModel }) {
  const text = explanation(answering);

  return (
    text && (
      <output className='mt-2 block px-4 text-sm text-muted-foreground'>
        {text}
      </output>
    )
  );
}

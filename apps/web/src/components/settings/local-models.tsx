import { ListStatus } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { type LocalTrial, useTryLocal } from '@/lib/data/local-models';
import { modelsQueryOptions } from '@/lib/data/models';
import { plural } from '@/lib/format';
import { assertNever } from '@lab/protocol/assert';
import { LOCAL } from '@lab/protocol/local';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

function wait(seconds: number) {
  return seconds < 90
    ? plural(seconds, 'second')
    : plural(Math.round(seconds / 60), 'minute');
}

function verdict(trial: LocalTrial) {
  switch (trial.kind) {
    case 'failed':
      return trial.message;
    case 'ready':
      return `Works with Lab. The first answer in a chat takes about ${wait(trial.seconds)}, and later ones are quicker.`;
    case 'slow':
      return 'Too slow for Lab here. It didn’t finish within 5 minutes.';
    case 'small_context':
      return 'Its context length is set below 32,000 tokens, which is too little for Lab.';
    case 'toolless':
      return 'It answers but didn’t use a tool when asked, so most of Lab won’t work with it.';
    default:
      return assertNever(trial);
  }
}

export function LocalModels({ onClose }: { onClose: () => void }) {
  const catalog = useQuery(modelsQueryOptions);
  const [trials, setTrials] = useState<Record<string, LocalTrial>>({});

  const attempt = useTryLocal();

  const models = (catalog.data?.models ?? []).filter(
    ({ provider }) => provider === LOCAL
  );

  const run = (id: string) =>
    attempt.mutate(id, {
      onSuccess: (trial) =>
        setTrials((current) => ({ ...current, [id]: trial })),
    });

  return (
    <Dialog onOpenChange={onClose} open>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>Test local models</DialogTitle>
          <DialogDescription>
            Checks that a model can use tools and how long it takes to answer.
            This loads the model into your server’s memory.
          </DialogDescription>
        </DialogHeader>
        <ListStatus query={catalog} subject='models' />
        <ul className='flex flex-col gap-4'>
          {models.map(({ id, name }) => {
            const testing = attempt.isPending && attempt.variables === id;

            const trial = testing ? undefined : trials[id];

            return (
              <li key={id} className='flex items-start gap-3'>
                <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
                  <span className='truncate font-medium'>{name}</span>
                  <output className='text-muted-foreground'>
                    {trial && verdict(trial)}
                  </output>
                </div>
                <Button
                  aria-label={`Test ${name}`}
                  disabled={attempt.isPending}
                  onClick={() => run(id)}
                  size='sm'
                  variant='outline'
                >
                  {testing ? 'Testing…' : 'Test'}
                </Button>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

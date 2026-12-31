import { Button } from '@/components/ui/button';
import { reportTrial } from '@/lib/data/artifacts';
import { plural } from '@/lib/format';
import { APP_ERROR_LIMIT } from '@lab/protocol/lengths';
import { TriangleAlert } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';

export function useAppErrors(version: number | undefined) {
  const [errors, setErrors] = useState<readonly string[]>([]);
  const [held, setHeld] = useState(false);
  const [from, setFrom] = useState(version);
  const reported = useRef({ errors, version });

  if (version !== from) {
    setFrom(version);
    setErrors([]);
    setHeld(false);
  }

  const readErrors = useCallback(
    () => (reported.current.version === version ? reported.current.errors : []),
    [version]
  );

  const onError = useCallback(
    (message: string) => {
      const current = readErrors();

      if (current.includes(message) || current.length >= APP_ERROR_LIMIT) {
        return;
      }

      reported.current = { errors: [...current, message], version };
      setErrors(reported.current.errors);
    },
    [readErrors, version]
  );

  const onHeld = useCallback(() => setHeld(true), []);

  return { errors, held, onError, onHeld, readErrors };
}

export function useAppTrial(
  conversationId: number,
  { id, version }: { id: string; version: number | undefined },
  readErrors: () => readonly string[],
  trying: boolean
) {
  return (blank: boolean) => {
    if (trying && version !== undefined) {
      void reportTrial(conversationId, id, {
        blank,
        errors: readErrors(),
        version,
      });
    }
  };
}

function fixRequest(title: string, errors: readonly string[]) {
  return [
    `The app “${title}” reported ${errors.length === 1 ? 'an error' : 'errors'}:`,
    ...errors.map((error) => `- ${error}`),
    'Please fix it.',
  ].join('\n');
}

export function AppErrors({
  errors,
  held,
  onFix,
  title,
}: {
  errors: readonly string[];
  held: boolean;
  onFix?: (request: string) => void;
  title: string;
}) {
  if (errors.length === 0) {
    return null;
  }

  return (
    <section
      aria-label='Errors'
      aria-live='polite'
      className='flex flex-col gap-2 border-t px-4 py-3 text-sm'
    >
      <div className='flex items-center gap-2'>
        <TriangleAlert
          aria-hidden='true'
          className='size-4 text-muted-foreground'
        />
        <span>{plural(errors.length, 'error')}</span>
        {onFix && (
          <Button
            className='ml-auto'
            onClick={() => onFix(fixRequest(title, errors))}
            size='sm'
            variant='quiet'
          >
            Fix with Lab
          </Button>
        )}
      </div>
      {held && <p>You’re still seeing the last version that worked.</p>}
      <ul className='flex flex-col gap-1 font-mono text-xs text-muted-foreground'>
        {errors.map((error) => (
          <li key={error} className='truncate'>
            {error}
          </li>
        ))}
      </ul>
    </section>
  );
}

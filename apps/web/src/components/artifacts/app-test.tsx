import { artifactCalls, testCalls } from '@/lib/data/artifact-calls';
import { reportTrial } from '@/lib/data/artifacts';
import { useLibraryImages } from '@/lib/data/library';
import { APP_TEST_ACTIONS } from '@lab/protocol/app-test';
import { APP_ERROR_LIMIT } from '@lab/protocol/lengths';
import { useMemo, useRef } from 'react';
import { z } from 'zod';

import type { Shown } from './app-view';
import { SandboxFrame } from './sandbox-frame';

const stepsSchema = z
  .array(
    z.object({
      do: z.enum(APP_TEST_ACTIONS),
      target: z.string(),
      text: z.string().optional(),
    })
  )
  .min(1);

export function AppTest({
  artifact: { html: made, id, kit, title, version },
  conversationId,
  test,
}: {
  artifact: Shown;
  conversationId: number;
  test: unknown;
}) {
  const errors = useRef(new Set<string>());

  const html = useLibraryImages(made, conversationId);

  const steps = useMemo(() => stepsSchema.safeParse(test).data, [test]);

  const call = useMemo(
    () => testCalls(artifactCalls(conversationId, id)),
    [conversationId, id]
  );

  if (!steps || html === undefined) {
    return null;
  }

  return (
    <div
      aria-hidden='true'
      className='pointer-events-none fixed top-0 left-0 w-96 opacity-0'
      data-slot='app-test'
      inert
    >
      <SandboxFrame
        height={640}
        html={html}
        kit={kit}
        on={{
          call,
          error: (message) => errors.current.add(message),
          tested: (problem) =>
            void reportTrial(conversationId, id, {
              blank: false,
              errors: [...(problem ? [problem] : []), ...errors.current].slice(
                0,
                APP_ERROR_LIMIT
              ),
              tested: true,
              version,
            }),
        }}
        test={steps}
        title={`${title} test`}
      />
    </div>
  );
}

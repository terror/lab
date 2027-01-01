import { defineExtension, section } from '@earendil-works/pi-durable';
import { type MemoryState, userDocs, templates } from '@lab/harness';

import { chatTool } from '../actions/agent-tool';
import { requireOwner } from '../core/records';
import { dayFormat, userTimezone } from '../core/timezone';
import { projectOf } from '../projects/service';
import { memoryAdd, memoryForget, memoryRead, memoryUpdate } from './actions';
import { tidy } from './tidy';

type State = Pick<MemoryState, 'instructions' | 'referenceChats'> & {
  memories: readonly MemoryState['memories'][number][];
};

function render(
  { instructions, memories, referenceChats }: State,
  { projectId, timeZone }: { projectId: number | undefined; timeZone: string }
) {
  const day = dayFormat(timeZone);

  const facts = (scope: number | undefined) =>
    memories
      .filter((entry) => entry.projectId === scope)
      .map(({ createdAt, details, id, stale, text: fact, updatedAt }) => ({
        day: day.format(updatedAt ?? createdAt),
        details: Boolean(details),
        id,
        stale: Boolean(stale),
        text: fact,
      }));

  const prompt = templates.memory({
    general: facts(undefined),
    instructions: instructions.trim(),
    project: projectId === undefined ? [] : facts(projectId),
    referenceChats: Boolean(referenceChats),
  });

  return prompt || undefined;
}

export const memory = defineExtension({
  name: 'lab.memory',
  ...tidy,
  sections: [
    section('memory', async ({ conversationId, read }, context) => {
      const doc = await read.snapshot(
        userDocs.memory,
        await requireOwner(conversationId),
        context
      );

      return doc
        ? render(doc, {
            projectId: (await projectOf(conversationId))?.id,
            timeZone: await userTimezone(conversationId, read, context),
          })
        : undefined;
    }),
  ],
  tools: [
    chatTool(memoryRead),
    chatTool(memoryAdd),
    chatTool(memoryUpdate),
    chatTool(memoryForget),
  ],
});

import { defineExtension, section } from '@earendil-works/pi-durable';
import { type MemoryState, userDocs, templates } from '@lab/harness';

import { agentTool } from '../actions/agent-tool';
import { requireOwner } from '../core/records';
import { dayFormat, userTimezone } from '../core/timezone';
import { requireProject } from '../projects/actions';
import { projectOf } from '../projects/service';
import {
  memoryAdd,
  memoryForget,
  memoryRead,
  memoryUpdate,
  requireMemory,
} from './actions';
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

const remembering = agentTool(memoryAdd, {
  before: async ({ ownerId }, { details, project_id, text }) => {
    const project =
      project_id === undefined
        ? undefined
        : await requireProject(ownerId, project_id);

    return {
      approval: {
        request: {
          action: 'Save a memory',
          summary: [
            text,
            ...(details ? [details] : []),
            ...(project ? [`Only in the “${project.name}” project`] : []),
          ],
        },
        when: 'outside',
      },
    };
  },
  declined: 'The user declined to save this memory.',
  hint: 'This is a new fact; it now also appears in your fact list.',
  note: 'The user approves it first when this chat has read outside content.',
});

const updating = agentTool(memoryUpdate, {
  before: async ({ ownerId }, { details, id, text }) => {
    if (details === undefined && text === undefined) {
      return {};
    }

    const current = await requireMemory(ownerId, id);

    return {
      approval: {
        request: {
          action: 'Change a memory',
          summary: [
            `From: ${current.text}`,
            ...(text === undefined ? [] : [`To: ${text}`]),
            ...(details === undefined
              ? []
              : [`Details: ${details || 'No details.'}`]),
          ],
        },
        when: 'outside',
      },
    };
  },
  declined: 'The user declined to change this memory.',
  hint: 'Your fact list now shows this version.',
  note: 'The user approves it first when this chat has read outside content.',
});

const forgetting = agentTool(memoryForget, {
  before: async ({ ownerId }, { id }) => {
    const { text } = await requireMemory(ownerId, id);

    return {
      approval: {
        request: { action: 'Forget a memory', summary: [text] },
        when: 'outside',
      },
      done: { id, text },
    };
  },
  declined: 'The user declined to forget this memory.',
  note: 'The user approves it first when this chat has read outside content.',
});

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
  tools: [agentTool(memoryRead), remembering, updating, forgetting],
});

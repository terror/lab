import { defineExtension, section } from '@earendil-works/pi-durable';
import { userDocs, templates } from '@lab/harness';

import { chatTool } from '../actions/agent-tool';
import { requireOwner } from '../core/records';
import { skillCreate, skillDelete, skillRead, skillUpdate } from './actions';

export const skills = defineExtension({
  name: 'lab.skills',
  sections: [
    section('skills', async ({ conversationId, read }, context) => {
      const doc = await read.snapshot(
        userDocs.skills,
        await requireOwner(conversationId),
        context
      );

      return templates.skills({ skills: doc?.skills ?? [] });
    }),
  ],
  tools: [
    chatTool(skillCreate),
    chatTool(skillDelete),
    chatTool(skillRead),
    chatTool(skillUpdate),
  ],
});

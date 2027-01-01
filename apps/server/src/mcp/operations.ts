import { z } from 'zod';

import type { Action, ActionName } from '../actions/action';
import type { ForAgents } from '../actions/operation';
import { chatDelete, chatMove, chatPin, chatRename } from '../chats/actions';
import {
  connectorAdd,
  connectorList,
  connectorRemove,
  connectorUpdate,
} from '../connectors/actions';
import {
  memoryAdd,
  memoryForget,
  memoryRead,
  memoryUpdate,
} from '../memory/actions';
import {
  projectCreate,
  projectDelete,
  projectFileDelete,
  projectFileList,
  projectList,
  projectUpdate,
} from '../projects/actions';
import {
  scheduleCreate,
  scheduleDelete,
  scheduleList,
  scheduleRun,
  scheduleUpdate,
} from '../schedules/actions';
import {
  skillCreate,
  skillDelete,
  skillRead,
  skillUpdate,
} from '../skills/actions';
import { trashList, trashPurge, trashRestore } from '../trash/actions';
import { actionTool } from './action-tool';

function given<Input extends z.ZodObject>(
  { shape }: Input,
  only: readonly string[] = Object.keys(shape),
  fields: object = {}
) {
  const picked = Object.entries({ ...shape, ...fields }).filter(([field]) =>
    only.includes(field)
  );

  return z.object(Object.fromEntries(picked)) as unknown as Input;
}

function offered<Name extends ActionName, Input extends z.ZodObject>({
  agents,
  commands,
  ...action
}: Action<Name, Input> & {
  agents: ForAgents<Input>;
  commands: readonly { name: string }[];
}) {
  const names = commands.map(({ name }) => name);

  if (!('asks' in agents)) {
    const runs = 'runs' in agents ? agents.runs : [];

    return {
      runs,
      withheld: agents.withheld
        ? names.filter((command) => !runs.includes(command))
        : [],
    };
  }

  const { fields, only, ...options } = agents;

  return {
    covered: names.map((command): [string, string] => [command, action.name]),
    tool: actionTool(
      { ...action, input: given(action.input, only, fields) },
      options
    ),
  };
}

export const operations = [
  offered(chatDelete),
  offered(chatMove),
  offered(chatPin),
  offered(chatRename),
  offered(connectorAdd),
  offered(connectorList),
  offered(connectorRemove),
  offered(connectorUpdate),
  offered(memoryAdd),
  offered(memoryForget),
  offered(memoryRead),
  offered(memoryUpdate),
  offered(projectCreate),
  offered(projectDelete),
  offered(projectFileDelete),
  offered(projectFileList),
  offered(projectList),
  offered(projectUpdate),
  offered(scheduleCreate),
  offered(scheduleDelete),
  offered(scheduleList),
  offered(scheduleRun),
  offered(scheduleUpdate),
  offered(skillCreate),
  offered(skillDelete),
  offered(skillRead),
  offered(skillUpdate),
  offered(trashList),
  offered(trashPurge),
  offered(trashRestore),
];

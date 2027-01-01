import { z } from 'zod';

import type { Action, ActionName } from '../actions/action';
import type { ForAgents } from '../actions/operation';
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

function picked<Input extends z.ZodObject>(
  input: Input,
  fields: readonly string[] = Object.keys(input.shape)
) {
  const shape = Object.entries(input.shape).filter(([field]) =>
    fields.includes(field)
  );

  return z.object(Object.fromEntries(shape)) as unknown as Input;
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

  if ('withheld' in agents) {
    return { commands: names, withheld: agents.withheld };
  }

  const { fields, ...options } = agents;

  return {
    commands: names,
    name: action.name,
    tool: actionTool(
      { ...action, input: picked(action.input, fields) },
      options
    ),
  };
}

export const operations = [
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

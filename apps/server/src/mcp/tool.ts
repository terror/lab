import { text } from '@lab/harness';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type {
  CallToolResult,
  ToolAnnotations,
} from '@modelcontextprotocol/sdk/types.js';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';

import type { User } from '../account/auth';
import { report } from '../core/report';

export type Caller = {
  agent: string;
  changes: boolean;
  control: boolean;
  user: User;
};

type Definition<Input extends z.ZodObject, Subject> = {
  description: string;
  input: Input;
  name: string;
  run: (subject: Subject, input: z.infer<Input>) => Promise<string>;
};

async function answer(run: () => Promise<string>): Promise<CallToolResult> {
  try {
    return { content: text(await run()) };
  } catch (error) {
    if (error instanceof HTTPException) {
      return { content: text(error.message), isError: true };
    }

    report(error);

    return {
      content: text('Couldn’t finish that. Try again.'),
      isError: true,
    };
  }
}

function tool<Input extends z.ZodObject>(
  annotations: ToolAnnotations,
  { description, input, name, run }: Definition<Input, Caller>,
  inputSchema: z.ZodObject = input
) {
  return (server: McpServer, caller: Caller) =>
    server.registerTool(
      name,
      { annotations, description, inputSchema },
      (args) => answer(async () => run(caller, input.parse(args)))
    );
}

export function readOnlyTool<Input extends z.ZodObject>({
  run,
  ...definition
}: Definition<Input, User>) {
  return tool(
    { readOnlyHint: true },
    { ...definition, run: ({ user }, input) => run(user, input) }
  );
}

export function controllingTool<Input extends z.ZodObject>({
  annotations,
  run,
  ...definition
}: Definition<Input, Caller> & { annotations: ToolAnnotations }) {
  const guarded: Definition<Input, Caller> = {
    ...definition,
    run: async (caller, input) => {
      if (!caller.control) {
        throw new HTTPException(403, {
          message:
            'This agent doesn’t have full control of Lab. The user can turn on “Can also make changes”, then “Full control”, for it in Lab, in Settings → Profile.',
        });
      }

      return run(caller, input);
    },
  };

  return tool(annotations, guarded, definition.input.strict());
}

export function changingTool<Input extends z.ZodObject>({
  run,
  ...definition
}: Definition<Input, Caller>) {
  return tool(
    { destructiveHint: false, readOnlyHint: false },
    {
      ...definition,
      run: async (caller, input) => {
        if (!caller.changes) {
          throw new HTTPException(403, {
            message:
              'This agent can only read. The user can turn on “Can also make changes” for it in Lab, in Settings → Profile.',
          });
        }

        return run(caller, input);
      },
    }
  );
}

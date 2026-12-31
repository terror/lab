import { text } from '@lab/harness';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';

import type { User } from '../account/auth';
import type { Effect } from '../actions/action';
import { report } from '../core/report';

export type Caller = {
  agent: string;
  user: User;
};

const hints: Record<
  Effect,
  { destructiveHint: boolean; readOnlyHint: boolean }
> = {
  change: { destructiveHint: false, readOnlyHint: false },
  read: { destructiveHint: false, readOnlyHint: true },
  remove: { destructiveHint: true, readOnlyHint: false },
  replace: { destructiveHint: true, readOnlyHint: false },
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

export function tool<Input extends z.ZodObject>({
  description,
  effect,
  input,
  name,
  run,
}: {
  description: string;
  effect: Effect;
  input: Input;
  name: string;
  run: (caller: Caller, input: z.infer<Input>) => Promise<string>;
}) {
  const inputSchema: z.ZodObject = input.strict();

  return (server: McpServer, caller: Caller) =>
    server.registerTool(
      name,
      { annotations: hints[effect], description, inputSchema },
      (args) => answer(async () => run(caller, input.parse(args)))
    );
}

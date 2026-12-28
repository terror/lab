import { text } from '@lab/harness';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';

import type { User } from '../account/auth';
import { report } from '../core/report';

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

export function readOnlyTool<Input extends z.ZodObject>({
  description,
  input,
  name,
  run,
}: {
  description: string;
  input: Input;
  name: string;
  run: (user: User, input: z.infer<Input>) => Promise<string>;
}) {
  const inputSchema: z.ZodObject = input;

  return (server: McpServer, user: User) =>
    server.registerTool(
      name,
      { annotations: { readOnlyHint: true }, description, inputSchema },
      (args) => answer(async () => run(user, input.parse(args)))
    );
}

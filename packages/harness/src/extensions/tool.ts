import { type ToolRegistration, defineTool } from '@earendil-works/pi-durable';

import type { StoredDetails, ToolName } from '../details';

export function labTool<Name extends ToolName, TParameters extends object>(
  definition: ToolRegistration<TParameters, StoredDetails<Name>> & {
    name: Name;
  }
) {
  return defineTool(definition);
}

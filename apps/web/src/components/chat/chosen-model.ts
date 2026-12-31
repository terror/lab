import type { ModelChoice } from '@/lib/data/models';
import type { agentState } from '@lab/protocol/activity';

export function chosenModel(
  agent: ReturnType<typeof agentState>
): ModelChoice | undefined {
  return (
    agent?.model && {
      id: agent.model.modelId,
      provider: agent.model.provider,
      thinkingLevel: agent.thinkingLevel,
    }
  );
}

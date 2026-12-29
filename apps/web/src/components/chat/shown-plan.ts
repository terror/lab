import type { Plan } from '@lab/protocol/plan';
import { useMemo } from 'react';

export function useShownPlan(plan: Plan | undefined, editable: boolean) {
  return useMemo(
    () =>
      plan && plan.steps.length > 0
        ? { editable, steps: plan.steps }
        : undefined,
    [plan, editable]
  );
}

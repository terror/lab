import type { Model, ModelChoice, ThinkingLevel } from '@/lib/data/models';
import { thinkingLevelSchema } from '@lab/protocol/schemas';

const levels = thinkingLevelSchema.options;

export const levelLabels: Record<ThinkingLevel, string> = {
  high: 'High',
  low: 'Low',
  max: 'Max',
  medium: 'Medium',
  minimal: 'Minimal',
  off: 'Off',
  xhigh: 'Extra high',
};

export function hasLevels(model: Model) {
  return model.thinkingLevels.length > 1;
}

function clamp(model: Model, level: ThinkingLevel) {
  const supported = (candidate: ThinkingLevel) =>
    model.thinkingLevels.includes(candidate);

  const index = levels.indexOf(level);

  return (
    levels.slice(index).find(supported) ??
    levels.slice(0, index).findLast(supported) ??
    'off'
  );
}

export function changedLevel(model: Model, choice: ModelChoice | undefined) {
  const level = currentLevel(model, choice);

  return hasLevels(model) && level !== model.defaultLevel ? level : undefined;
}

export function currentLevel(model: Model, choice: ModelChoice | undefined) {
  return clamp(model, choice?.thinkingLevel ?? model.defaultLevel);
}

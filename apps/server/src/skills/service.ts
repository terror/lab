import type { Skill, SkillsState } from '@lab/harness';
import { SKILL_LIMIT } from '@lab/protocol/lengths';

type SkillFields = Pick<Skill, 'description' | 'instructions' | 'name'>;

export type SkillChange =
  | { kind: 'duplicate' }
  | { kind: 'full' }
  | { kind: 'missing' }
  | { kind: 'saved'; skill: Skill };

function taken(state: SkillsState, name: string, except?: string) {
  const key = name.trim().toLowerCase();

  return state.skills.some(
    (skill) => skill.id !== except && skill.name.trim().toLowerCase() === key
  );
}

export function createSkill(
  state: SkillsState,
  { id, now, ...fields }: SkillFields & { id: string; now: number }
): SkillChange {
  const existing = state.skills.find((skill) => skill.id === id);

  if (existing) {
    return { kind: 'saved', skill: { ...existing } };
  }

  if (state.skills.length >= SKILL_LIMIT) {
    return { kind: 'full' };
  }

  if (taken(state, fields.name)) {
    return { kind: 'duplicate' };
  }

  const skill = { ...fields, createdAt: now, id, updatedAt: now };

  state.skills.push(skill);

  return { kind: 'saved', skill };
}

export function updateSkill(
  state: SkillsState,
  { id, now, ...fields }: Partial<SkillFields> & { id: string; now: number }
): SkillChange {
  const skill = state.skills.find((entry) => entry.id === id);

  if (!skill) {
    return { kind: 'missing' };
  }

  if (fields.name !== undefined && taken(state, fields.name, id)) {
    return { kind: 'duplicate' };
  }

  Object.assign(
    skill,
    Object.fromEntries(
      Object.entries(fields).filter(([, value]) => value !== undefined)
    ),
    { updatedAt: now }
  );

  return { kind: 'saved', skill: { ...skill } };
}

export function deleteSkill(state: SkillsState, id: string) {
  const index = state.skills.findIndex((skill) => skill.id === id);

  const removed = index < 0 ? undefined : state.skills.splice(index, 1)[0];

  return removed && { ...removed };
}

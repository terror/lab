import { sceneFor, sceneOptions } from '@/scenes/scenes';

const today = new Date();

export const wardrobe = sceneOptions
  .filter(({ value }) => value !== 'auto')
  .map(({ label, value }) => ({
    label: value === 'none' ? 'No outfit' : label,
    look: sceneFor(value, today)?.outfit,
  }));

export const inSeason = wardrobe.findIndex(
  ({ look }) => look === sceneFor('auto', today)?.outfit
);

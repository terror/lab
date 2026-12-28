import type { Scene } from './scene';

const modules = import.meta.glob<Scene>('./*/scene.ts', {
  eager: true,
  import: 'scene',
});

const scenes = new Map(
  Object.entries(modules).map(([path, scene]) => [
    path.split('/')[1] ?? path,
    scene,
  ])
);

export const sceneOptions = [
  { label: 'Automatic', value: 'auto' },
  { label: 'None', value: 'none' },
  ...[...scenes]
    .toSorted(([, a], [, b]) => a.season.from - b.season.from)
    .map(([value, { label }]) => ({ label, value })),
];

export function inSeason({ from, to }: Scene['season'], day: Date) {
  const today = (day.getMonth() + 1) * 100 + day.getDate();

  return from <= to
    ? from <= today && today <= to
    : from <= today || today <= to;
}

export function sceneFor(choice: string, day: Date) {
  if (choice === 'none') {
    return undefined;
  }

  return (
    scenes.get(choice) ??
    [...scenes.values()].find(({ season }) => inSeason(season, day))
  );
}

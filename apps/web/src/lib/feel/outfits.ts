import { type Look, type OutfitName, lookOf } from '@/components/ui/outfit';
import type { Milestone } from '@/lib/data/milestones';
import type { Scene } from '@/scenes/scene';

const earned: Record<Milestone, OutfitName> = {
  app: 'goggles',
  chat: 'rosette',
  run: 'nightcap',
};

const holidays: { from: number; name: OutfitName; to: number }[] = [
  { from: 101, name: 'party-hat', to: 107 },
  { from: 214, name: 'heart', to: 214 },
  { from: 1025, name: 'witch-hat', to: 1031 },
  { from: 1201, name: 'santa-hat', to: 1230 },
  { from: 1231, name: 'party-hat', to: 1231 },
];

function easter(year: number) {
  const a = year % 19;
  const d = (19 * a + 24) % 30;
  const e = (2 * (year % 4) + 4 * (year % 7) + 6 * d + 5) % 7;
  const early = e === 6 && (d === 29 || (d === 28 && a > 10));

  return new Date(year, 2, 22 + d + e - (early ? 7 : 0));
}

function holidayOn(day: Date): OutfitName | undefined {
  const sunday = easter(day.getFullYear());

  const near = [-2, -1, 0, 1].some(
    (offset) =>
      new Date(
        sunday.getFullYear(),
        sunday.getMonth(),
        sunday.getDate() + offset
      ).toDateString() === day.toDateString()
  );

  if (near) {
    return 'bunny-ears';
  }

  const today = (day.getMonth() + 1) * 100 + day.getDate();

  return holidays.find(({ from, to }) => from <= today && today <= to)?.name;
}

export function outfitFor({
  day,
  milestone,
  picked,
  scene,
}: {
  day: Date;
  milestone: Milestone | null;
  picked: boolean;
  scene: Pick<Scene, 'outfit'> | undefined;
}): Look | undefined {
  if (milestone) {
    return lookOf(earned[milestone]);
  }

  if (day.getMonth() === 9 && day.getDate() === 22) {
    return lookOf('candle');
  }

  if (picked && scene) {
    return scene.outfit;
  }

  const holiday = holidayOn(day);

  return holiday ? lookOf(holiday) : scene?.outfit;
}

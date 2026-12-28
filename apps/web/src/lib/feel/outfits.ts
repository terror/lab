import type { OutfitName } from '@/components/ui/outfit';
import type { Milestone } from '@/lib/data/milestones';

const earned: Record<Milestone, OutfitName> = {
  app: 'goggles',
  chat: 'rosette',
  run: 'nightcap',
};

const seasonal: Partial<Record<number, OutfitName>> = {
  1: 'party-hat',
  2: 'heart',
  4: 'bunny-ears',
  10: 'witch-hat',
  12: 'santa-hat',
};

export function outfitFor(day: Date, milestone: Milestone | null) {
  if (milestone) {
    return earned[milestone];
  }

  const month = day.getMonth() + 1;

  return month === 10 && day.getDate() === 22 ? 'candle' : seasonal[month];
}

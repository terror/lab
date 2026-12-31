import type { Piece } from '@/components/ui/outfit';

export type Sprite = Omit<Piece, 'part' | 'x' | 'y'>;

export type Trimmings = {
  air: [Sprite, Sprite, Sprite];
  edge: { rise: number; rows: string[] };
  emblem: string[];
  fill: string;
  ground: Sprite;
  hat: Sprite;
  view: { rows: string[]; sky: string };
};

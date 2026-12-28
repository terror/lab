export type Cue = 'send' | 'type';

export type Stage = {
  box: { height: number; left: number; top: number; width: number } | undefined;
  height: number;
  ink: (token: string) => string;
  width: number;
};

export type Performer = {
  cue: (cue: Cue, stage: Stage) => void;
  draw: (context: CanvasRenderingContext2D, stage: Stage) => void;
  step: (seconds: number, stage: Stage) => void;
};

export type Scene = {
  label: string;
  load: () => Promise<(day: Date) => Performer>;
  season: { from: number; to: number };
};

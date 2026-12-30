import type { Lab } from './lab';

type Flags = Record<string, string | true>;

type Input = {
  args: string[];
  flags: Partial<Record<string, string | boolean>>;
  lab: Lab;
};

export type Command = {
  flags?: Flags;
  run: (input: Input) => AsyncIterable<string> | Promise<string>;
  summary: string;
};

export type Commands = Record<string, Command>;

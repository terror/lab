import {
  type Static,
  bool,
  compile,
  lit,
  num,
  obj,
  oneOf,
  str,
  union,
  unknown,
} from '@earendil-works/pi-schema';
import type { AppTestStep } from '@lab/protocol/app-test';
import {
  APP_ERROR_LENGTH,
  APP_MESSAGE_LENGTH,
  APP_PART_LENGTH,
} from '@lab/protocol/lengths';

const open = { open: true } as const;

const part = str({ maxLength: APP_PART_LENGTH });

const problem = str({ maxLength: APP_ERROR_LENGTH });

const text = str({ maxLength: APP_MESSAGE_LENGTH });

const fromFrame = union([
  obj(
    {
      active: bool(),
      args: unknown(),
      id: num(),
      method: str({ maxLength: 100 }),
      type: lit('call'),
    },
    open
  ),
  obj({ message: problem, run: num(), type: lit('error') }, open),
  obj(
    {
      free: bool(),
      left: num(),
      phase: oneOf(['cancel', 'drop', 'move', 'start']),
      top: num(),
      touch: bool(),
      type: lit('grab'),
      x: num(),
      y: num(),
    },
    open
  ),
  obj({ run: num(), type: lit('held') }, open),
  obj({ type: lit('open'), url: text }, open),
  obj({ html: part, label: part, path: part, type: lit('picked') }, open),
  obj({ type: lit('ready') }, open),
  obj({ text, type: lit('send') }, open),
  obj({ blank: bool(), run: num(), type: lit('settled') }, open),
  obj({ type: lit('shown') }, open),
  obj({ height: num(), type: lit('size') }, open),
  obj({ problem, type: lit('tested') }, open),
  obj({ type: lit('watch') }, open),
]);

export type FromFrame = Static<typeof fromFrame>;

export type AppPart = Pick<
  Extract<FromFrame, { type: 'picked' }>,
  'html' | 'label' | 'path'
>;

export type ToFrame =
  | {
      dark: boolean;
      html: string;
      keep: boolean;
      run: number;
      scripts: boolean;
      title: string;
      type: 'render';
    }
  | { dark: boolean; theme: string; type: 'theme' }
  | { error: string; id: number; type: 'reply' }
  | { id: number; type: 'reply'; value: unknown }
  | { key?: string; type: 'saved' }
  | { on: boolean; type: 'picking' }
  | { steps: readonly AppTestStep[]; type: 'test' }
  | { title: string; type: 'title' }
  | { type: 'grabbable' };

const { check } = compile(fromFrame);

export function readFromFrame(data: unknown): FromFrame | undefined {
  return check(data) ? data : undefined;
}

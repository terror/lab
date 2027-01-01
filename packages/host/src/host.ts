import type { z } from 'zod';

import {
  type Ability,
  type CallName,
  type Details,
  type EventName,
  type Inputs,
  type Name,
  type Replies,
  calls,
  events,
} from './contract';

export type Call = (input: object | undefined) => Promise<unknown>;

export type Listen = (listener: (detail: unknown) => void) => () => void;

/** What one kind of window does, and how. */
export type Shell = {
  abilities: readonly Ability[];
  calls: Partial<Record<CallName, Call>>;
  events: Partial<Record<EventName, Listen>>;
};

const replies: { [T in CallName]: { reply: z.ZodType<Replies[T]> } } = calls;

const details: { [T in EventName]: z.ZodType<Details[T]> } = events;

type Input<T extends CallName> = undefined extends Inputs[T]
  ? [input?: Inputs[T]]
  : [input: Inputs[T]];

export function createHost(shellOf: () => Shell) {
  return {
    call: async <T extends CallName>(name: T, ...[input]: Input<T>) => {
      const call = shellOf().calls[name];

      if (!call) {
        throw new Error(`This window can’t ${name}`);
      }

      return replies[name].reply.parse(await call(input));
    },
    can: (name: Name) => {
      const { abilities, calls: able, events: heard } = shellOf();

      const handlers: Partial<Record<Name, unknown>> = { ...able, ...heard };

      return (
        handlers[name] !== undefined ||
        abilities.some((ability) => ability === name)
      );
    },
    on: <T extends EventName>(
      name: T,
      listener: (detail: Details[T]) => void
    ) => {
      const listen = shellOf().events[name];

      return (
        listen?.((detail) => listener(details[name].parse(detail))) ??
        (() => undefined)
      );
    },
  };
}

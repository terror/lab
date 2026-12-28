import {
  type Static,
  arr,
  compile,
  int,
  lit,
  num,
  obj,
  oneOf,
  opt,
  str,
  union,
} from '@earendil-works/pi-schema';
import { assertNever } from '@lab/protocol/assert';

import { scriptElements } from './elements';

const NAME = '^[a-z][a-z0-9-]{0,29}$';

const CSS_VALUE = '^[\\w .%#(),+-]{1,60}$';

const label = str({ maxLength: 30, minLength: 1 });

const name = str({ pattern: NAME });

const tweak = union([
  obj({
    label,
    name,
    type: lit('color'),
    value: int({ maximum: 6, minimum: 0 }),
  }),
  obj({
    label,
    name,
    options: arr(obj({ label, value: str({ pattern: CSS_VALUE }) }), {
      maxItems: 5,
      minItems: 2,
    }),
    type: lit('choice'),
    value: str({ pattern: CSS_VALUE }),
  }),
  obj({
    label,
    max: num(),
    min: num(),
    name,
    step: opt(num({ exclusiveMinimum: 0 })),
    type: lit('range'),
    unit: opt(oneOf(['%', 'px', 'rem'])),
    value: num(),
  }),
]);

export type Tweak = Static<typeof tweak>;

export type TweakValues = Record<string, number | string>;

const { check } = compile(arr(tweak, { maxItems: 6 }));

function tweakElement(html: string) {
  return scriptElements(html).find(({ tag }) =>
    /\bid=["']?lab-tweaks\b/i.test(tag)
  );
}

function allowed(item: Tweak) {
  switch (item.type) {
    case 'choice':
      return item.options.some(({ value }) => value === item.value);
    case 'color':
      return true;
    case 'range':
      return item.value >= item.min && item.value <= item.max;
    default:
      return assertNever(item);
  }
}

function valid(value: unknown): value is Tweak[] {
  return (
    check(value) &&
    value.every(allowed) &&
    new Set(value.map((item) => item.name)).size === value.length
  );
}

export function readTweaks(html: string): Tweak[] | undefined {
  const element = tweakElement(html);

  if (!element) {
    return [];
  }

  try {
    const tweaks: unknown = JSON.parse(element.code);

    return valid(tweaks) ? tweaks : undefined;
  } catch {
    return undefined;
  }
}

function merged(tweaks: Tweak[], values: TweakValues) {
  return tweaks.map((item) => ({
    ...item,
    value: values[item.name] ?? item.value,
  }));
}

export function setTweaks(html: string, values: TweakValues) {
  const element = tweakElement(html);

  const tweaks = merged(readTweaks(html) ?? [], values);

  if (!element || tweaks.length === 0 || !valid(tweaks)) {
    return undefined;
  }

  const source = JSON.stringify(tweaks).replaceAll('<', '\\u003c');

  return `${html.slice(0, element.start)}${source}${html.slice(element.end)}`;
}

function cssValue(item: Tweak) {
  switch (item.type) {
    case 'choice':
      return item.value;
    case 'color':
      return item.value === 0 ? 'var(--primary)' : `var(--chart-${item.value})`;
    case 'range':
      return `${item.value}${item.unit ?? ''}`;
    default:
      return assertNever(item);
  }
}

export function tweakStyle(html: string, values: TweakValues = {}) {
  const tweaks = merged(readTweaks(html) ?? [], values);

  return valid(tweaks)
    ? tweaks.map((item) => `--tweak-${item.name}:${cssValue(item)};`).join('')
    : '';
}

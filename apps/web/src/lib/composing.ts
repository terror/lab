import type { KeyboardEvent } from 'react';

const SAFARI_JUST_COMPOSED = 229;

export function composing({ nativeEvent }: KeyboardEvent) {
  return (
    nativeEvent.isComposing ||
    // oxlint-disable-next-line typescript/no-deprecated -- Safari ends a composition before its last key and marks that key only here.
    nativeEvent.keyCode === SAFARI_JUST_COMPOSED
  );
}

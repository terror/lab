/// <reference types="react-native" />

declare function setTimeout<Args extends unknown[]>(
  handler: (...args: Args) => void,
  delay?: number,
  ...args: Args
): NodeJS.Timeout;

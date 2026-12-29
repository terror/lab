export const networkModes = ['ask', 'any', 'none'] as const;

export type NetworkMode = (typeof networkModes)[number];

export const defaultNetwork: NetworkMode = 'ask';

export function networkOf(saved: string | undefined): NetworkMode {
  return networkModes.find((mode) => mode === saved) ?? defaultNetwork;
}

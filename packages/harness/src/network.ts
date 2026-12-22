export const networkModes = ['full', 'registries', 'none'] as const;

export type NetworkMode = (typeof networkModes)[number];

export const defaultNetwork: NetworkMode = 'full';

import { createContext } from 'react';

export const Choose = createContext<((label: string) => void) | undefined>(
  undefined
);

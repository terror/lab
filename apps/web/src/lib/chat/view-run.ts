import { createContext } from 'react';

export const ViewRun = createContext<((entryId: number) => void) | undefined>(
  undefined
);

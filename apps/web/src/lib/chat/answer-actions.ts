import type { BranchRequest } from '@/lib/data/branches';
import { createContext } from 'react';

export const AnswerActions = createContext<{
  focusComposer?: () => void;
  onFork?: (request: BranchRequest) => void;
  onQuote?: (text: string) => void;
  onSide?: (after: number, text: string) => void;
  onViewRun?: (entryId: number) => void;
}>({});

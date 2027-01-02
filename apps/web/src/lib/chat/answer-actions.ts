import type { BranchRequest } from '@/lib/data/branches';
import { createContext } from 'react';

export const AnswerActions = createContext<{
  onFork?: (request: BranchRequest) => void;
  onMark?: (name: string, marked: File) => void;
  onQuote?: (text: string) => void;
  onSide?: (after: number, text: string) => void;
  onViewRun?: (entryId: number) => void;
}>({});

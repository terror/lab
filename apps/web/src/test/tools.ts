import type { ToolView } from '@/components/tools';

export function toolViewOf(view: Partial<ToolView> = {}): ToolView {
  return {
    args: {},
    callId: 'foo',
    details: undefined,
    history: [],
    output: '',
    status: 'done',
    ...view,
  };
}

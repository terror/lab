import { TextButton } from '@/components/ui/text-button';
import { readError } from '@lab/server/schemas';
import { useState } from 'react';

import { ToolFailure } from './errors';
import { PreviewPassage, Raw } from './previews';
import { toolRenderer } from './registry';
import { type ToolView } from './types';

export {
  type ToolProgress,
  type ToolRecord,
  type ToolResult,
  type ToolView,
  ToolConversation,
  ToolHistory,
} from './types';
export { failedTitle } from './format';
export { toolRenderer } from './registry';

export function ToolBody(props: ToolView & { name: string }) {
  const [raw, setRaw] = useState(false);

  const renderer = toolRenderer(props.name);

  const error = readError(props.details);

  const preview = error ? (
    <ToolFailure error={error} />
  ) : (
    renderer.preview?.(props)
  );

  return (
    <>
      {preview ??
        (props.output && <PreviewPassage>{props.output}</PreviewPassage>)}
      <div className='flex items-center gap-4'>
        {renderer.actions}
        <TextButton onClick={() => setRaw(!raw)}>
          {raw ? 'Hide raw output' : 'Show raw output'}
        </TextButton>
      </div>
      {raw && <Raw {...props} />}
    </>
  );
}

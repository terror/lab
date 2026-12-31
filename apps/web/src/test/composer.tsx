import { Composer } from '@/components/composer/composer';
import type { ComponentProps } from 'react';

export const files = Array.from({ length: 7 }, () => ({
  name: 'foo',
  text: 'foo',
  type: 'file' as const,
}));

export function composer(props: Partial<ComponentProps<typeof Composer>> = {}) {
  return (
    <Composer
      attachments={[]}
      draft=''
      draftId='new'
      model={undefined}
      onAttachmentsChange={() => undefined}
      onDraftChange={() => undefined}
      onModelChange={() => undefined}
      onSubmit={() => undefined}
      {...props}
    />
  );
}

export function paste(message: Element, pasted: File[], text?: string) {
  const clipboardData = new DataTransfer();

  if (text !== undefined) {
    clipboardData.setData('text/plain', text);
  }

  for (const file of pasted) {
    clipboardData.items.add(file);
  }

  return message.dispatchEvent(
    new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData,
    })
  );
}

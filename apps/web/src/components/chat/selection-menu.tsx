import { Button } from '@/components/ui/button';
import { useMediaQuery } from '@/lib/media';
import { MessageSquarePlus, TextQuote } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useEffect, useMemo, useState } from 'react';

type Selected = { range: Range; root: Element; text: string };

function quotable(node: Node) {
  const element = node instanceof Element ? node : node.parentElement;

  return element?.closest('[data-quotable]');
}

function readSelection(): Selected | undefined {
  const selection = window.getSelection();

  const text = selection?.toString().trim();

  if (!selection || !text) {
    return undefined;
  }

  const range = selection.getRangeAt(0).cloneRange();

  const root = quotable(range.startContainer);

  if (!root) {
    return undefined;
  }

  if (!root.contains(range.endContainer)) {
    const whole = range.toString().trim();

    range.setEnd(root, root.childNodes.length);

    if (range.toString().trim() !== whole) {
      return undefined;
    }
  }

  return { range, root, text };
}

function useSelected() {
  const [selected, setSelected] = useState<Selected>();

  useEffect(() => {
    let pressed = false;

    const read = () => setSelected(pressed ? undefined : readSelection());

    const press = () => {
      pressed = true;
    };

    const release = () => {
      pressed = false;
      read();
    };

    document.addEventListener('pointerdown', press);
    document.addEventListener('pointerup', release);
    document.addEventListener('pointercancel', release);
    document.addEventListener('selectionchange', read);

    return () => {
      document.removeEventListener('pointerdown', press);
      document.removeEventListener('pointerup', release);
      document.removeEventListener('pointercancel', release);
      document.removeEventListener('selectionchange', read);
    };
  }, []);

  return [selected, () => setSelected(undefined)] as const;
}

function clearOfPhoneMenu({ range, root }: Selected) {
  const chat = root.closest('[data-chat]') ?? root;

  const { bottom, height, left, top, width } = chat.getBoundingClientRect();

  const selection = range.getBoundingClientRect();

  const low = selection.top + selection.height / 2 > top + height / 2;

  return low
    ? { rect: new DOMRect(left, top, width, 0), side: 'bottom' as const }
    : { rect: new DOMRect(left, bottom, width, 0), side: 'top' as const };
}

export function SelectionMenu({
  chat = 'main',
  onQuote,
  sideOf,
}: {
  chat?: 'main' | 'side';
  onQuote: (text: string) => void;
  sideOf?: (root: Element) => ((text: string) => void) | undefined;
}) {
  const [selected, dismiss] = useSelected();
  const touch = useMediaQuery('(pointer: coarse)');

  const anchor = useMemo(
    () =>
      selected && {
        current: {
          contextElement: selected.root,
          getBoundingClientRect: () =>
            touch
              ? clearOfPhoneMenu(selected).rect
              : selected.range.getBoundingClientRect(),
        },
      },
    [selected, touch]
  );

  if (!selected || !anchor) {
    return null;
  }

  const place =
    selected.root.closest<HTMLElement>('[data-chat]')?.dataset.chat ?? 'main';

  if (place !== chat) {
    return null;
  }

  const onSide = sideOf?.(selected.root);

  const pick = (action: (text: string) => void) => {
    window.getSelection()?.removeAllRanges();
    dismiss();
    action(selected.text);
  };

  return (
    <Popover.Root onOpenChange={dismiss} open>
      <Popover.Anchor virtualRef={anchor} />
      <Popover.Portal>
        <Popover.Content
          aria-label='Selected text'
          className='z-50 flex animate-in rounded-menu bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-base ease-out fade-in-0 zoom-in-95'
          collisionPadding={8}
          hideWhenDetached={!touch}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => event.preventDefault()}
          role='toolbar'
          side={touch ? clearOfPhoneMenu(selected).side : 'top'}
          sideOffset={6}
          updatePositionStrategy='always'
        >
          <Button
            onClick={() => pick(onQuote)}
            size='sm'
            type='button'
            variant='ghost'
          >
            <TextQuote aria-hidden='true' />
            Quote
          </Button>
          {onSide && (
            <Button
              onClick={() => pick(onSide)}
              size='sm'
              type='button'
              variant='ghost'
            >
              <MessageSquarePlus aria-hidden='true' />
              Side chat
            </Button>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

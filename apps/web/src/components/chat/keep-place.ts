import { useMessageScroller } from '@/components/ui/message-scroller';
import { type RefObject, useEffect } from 'react';

type Place = { element: Element; share: number };

const AT_END = 8;

function spanning(container: Element, line: number): Element {
  const child = [...container.children].find((candidate) => {
    const { bottom, top } = candidate.getBoundingClientRect();

    return top <= line && bottom > line;
  });

  return child ? spanning(child, line) : container;
}

function messageFrom(row: Element | null | undefined) {
  let message = row;

  while (message && !message.hasAttribute('data-message-id')) {
    message = message.nextElementSibling;
  }

  return message;
}

function messageAt(rows: HTMLCollection, line: number) {
  let low = 0;
  let high = rows.length;

  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const message = messageFrom(rows[middle]);

    if (!message || message.getBoundingClientRect().bottom > line) {
      high = middle;
    } else {
      low = middle + 1;
    }
  }

  return messageFrom(rows[low]);
}

function placeIn(viewport: HTMLElement): Place | undefined {
  const { clientHeight, scrollHeight, scrollTop } = viewport;

  const content = viewport.firstElementChild;
  const spacer = content?.lastElementChild;

  if (
    scrollHeight - scrollTop - clientHeight <= AT_END ||
    (spacer instanceof HTMLElement && spacer.offsetHeight)
  ) {
    return undefined;
  }

  const line = viewport.getBoundingClientRect().top;

  const message = content && messageAt(content.children, line);

  if (!message) {
    return undefined;
  }

  const element = spanning(message, line);

  const { height, top } = element.getBoundingClientRect();

  return { element, share: Math.max(0, (line - top) / height) };
}

export function useKeepPlace(ref: RefObject<HTMLElement | null>) {
  const { scrollToMessage } = useMessageScroller();

  useEffect(() => {
    const viewport = ref.current;

    if (!viewport) {
      return undefined;
    }

    let place: Place | undefined;
    let restored: number | undefined;
    let width = viewport.clientWidth;

    const remember = () => {
      if (viewport.clientWidth !== width || viewport.scrollTop === restored) {
        return;
      }

      place = placeIn(viewport);
      restored = undefined;
    };

    const observer = new ResizeObserver(() => {
      if (viewport.clientWidth === width) {
        return;
      }

      width = viewport.clientWidth;

      const message = place?.element.closest<HTMLElement>('[data-message-id]');

      if (!place || !message?.dataset.messageId || !message.parentElement) {
        return;
      }

      const { height, top } = place.element.getBoundingClientRect();

      const inside =
        top - message.getBoundingClientRect().top + place.share * height;

      const { paddingTop } = getComputedStyle(message.parentElement);

      scrollToMessage(message.dataset.messageId, {
        behavior: 'auto',
        scrollMargin: -inside - parseFloat(paddingTop),
      });

      restored = viewport.scrollTop;
    });

    observer.observe(viewport);
    viewport.addEventListener('scroll', remember, { passive: true });

    return () => {
      observer.disconnect();
      viewport.removeEventListener('scroll', remember);
    };
  }, [ref, scrollToMessage]);
}

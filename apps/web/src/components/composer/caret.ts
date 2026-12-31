import { useState } from 'react';

const EDGE = 64;

const TALLEST = 320;

export type Room = { below: boolean; height: number };

type Caret = {
  at: number;
  field: HTMLTextAreaElement;
  room: Room;
  text: string;
};

function roomAround(field: HTMLTextAreaElement): Room {
  const { bottom, top } = (
    field.closest('[data-slot=composer-box]') ?? field
  ).getBoundingClientRect();

  const above = top - EDGE;

  const under = (window.visualViewport?.height ?? window.innerHeight) - bottom;

  const below = above < TALLEST && under > above;

  return { below, height: Math.min(TALLEST, below ? under : above) };
}

export function useCaret(draft: string) {
  const [caret, setCaret] = useState<Caret>();

  return {
    caret: caret?.text === draft ? caret : undefined,
    onCaret: (field: HTMLTextAreaElement) => {
      const { selectionEnd, selectionStart, value } = field;

      setCaret({
        at: selectionStart === selectionEnd ? selectionStart : 0,
        field,
        room: roomAround(field),
        text: value,
      });
    },
    onLeave: () => setCaret(undefined),
  };
}

export type CaretState = ReturnType<typeof useCaret>['caret'];

export function typeInto(
  field: HTMLTextAreaElement,
  text: string,
  start: number,
  end: number
) {
  field.setRangeText(text, start, end, 'end');
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

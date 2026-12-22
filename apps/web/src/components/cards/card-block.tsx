import { cardText } from '@lab/server/schemas';
import { type ParseResult, createParser } from '@openuidev/lang-core';
import { Component, type ReactNode, useMemo } from 'react';
import type { CustomRendererProps } from 'streamdown';

import { CardPart, library } from './library';

const CARD_LENGTH = 20_000;

const parser = createParser(library.toJSONSchema(), library.root);

function reused(code: string) {
  const bare = code.replace(/"(?:\\.|[^"\\])*"/g, '');

  const names = bare.match(/[a-z_]\w*/gi) ?? [];

  const defined = new Set(
    [...bare.matchAll(/^\s*(\w+)\s*=/gm)].map(([, name]) => name)
  );

  return [...defined].some(
    (name) => names.filter((used) => used === name).length > 2
  );
}

function read(code: string) {
  if (code.length > CARD_LENGTH || reused(code)) {
    return undefined;
  }

  try {
    return parser.parse(code);
  } catch {
    return undefined;
  }
}

function complete({ meta, root }: ParseResult) {
  return (
    root !== null &&
    root.typeName === library.root &&
    root.hasDynamicProps === false &&
    meta.errors.length + meta.orphaned.length + meta.unresolved.length === 0
  );
}

class Boundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  static getDerivedStateFromError() {
    return { failed: true };
  }

  override state = { failed: false };

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function CardBlock({ code, isIncomplete }: CustomRendererProps) {
  const card = useMemo(() => read(code), [code]);

  const text = <p className='whitespace-pre-wrap'>{cardText(code) || code}</p>;

  if (!isIncomplete && !(card && complete(card))) {
    return text;
  }

  return (
    <Boundary
      key={isIncomplete ? 'writing' : 'written'}
      fallback={isIncomplete ? null : text}
    >
      {card?.root && <CardPart node={card.root} />}
    </Boundary>
  );
}

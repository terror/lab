import type { Speaker, SpeakerOf } from '@/components/chat/speakers';
import type { Row } from '@/lib/chat/rows';

const GROUP_MS = 5 * 60_000;

export type Asker = Speaker | 'me';

export type Voice = { asker?: Asker; place?: 'first' | 'next' };

function follows(
  previous: Row | undefined,
  row: Extract<Row, { kind: 'user' }>,
  speakerOf: SpeakerOf
) {
  return (
    previous?.kind === 'user' &&
    speakerOf(previous.bubble.author)?.id ===
      speakerOf(row.bubble.author)?.id &&
    (row.sent ?? 0) - (previous.sent ?? 0) < GROUP_MS
  );
}

export function voicesOf(rows: readonly Row[], speakerOf: SpeakerOf) {
  const voices = new Map<Row, Voice>();

  let asker: Asker | undefined;

  for (const [index, row] of rows.entries()) {
    const previous = rows[index - 1];

    if (row.kind === 'user') {
      if (row.bubble.asked !== false) {
        asker =
          row.task === undefined
            ? (speakerOf(row.bubble.author) ?? 'me')
            : undefined;
      }

      voices.set(row, {
        place: follows(previous, row, speakerOf) ? 'next' : 'first',
      });
    }

    if (row.kind === 'assistant' && previous?.kind !== 'assistant') {
      voices.set(row, { asker });
    }
  }

  return voices;
}

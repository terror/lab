import { Pills } from '@/components/ui/pills';
import { useMediaQuery } from '@/lib/media';
import { useState } from 'react';

import { type Easel, Figure } from '../art/pixel-art';
import { modelTank, phone, sofa, study } from '../art/things';
import { Markdown } from '../prose';
import { guideFor, privacyOf, questions, roomsFor } from './setup';

const WIDTH = 56;

const HEIGHT = 45;

const TOP = 5;

const rooms = [
  { id: 'lab', name: 'Lab', thing: study },
  { id: 'model', name: 'Your model', thing: modelTank },
  { id: 'devices', name: 'Your devices', thing: phone },
  { id: 'household', name: 'Your household', thing: sofa },
] as const;

type Needed = ReturnType<typeof roomsFor>;

function draw(
  { at, clip, ink, pen, seconds }: Easel,
  shown: readonly (typeof rooms)[number][],
  across: number,
  needed: Needed
) {
  const columns = across * WIDTH;
  const rows = Math.ceil(shown.length / across);

  pen(0, 4, columns, rows * HEIGHT + 2, ink.wall);
  pen(0, 0, columns, 1, ink.edge);
  pen(0, 1, columns, 3, ink.snow);

  for (let index = 0; index < rows * across; index += 1) {
    const room = shown[index];
    const open = room !== undefined && needed.includes(room.id);
    const last = (index + 1) % across === 0;
    const x = (index % across) * WIDTH + 1;
    const y = TOP + Math.floor(index / across) * HEIGHT;
    const width = last ? WIDTH - 2 : WIDTH - 1;

    pen(x, y, width, HEIGHT - 1, open ? ink.room : ink.snow);
    pen(x, y + HEIGHT - 3, width, 2, open ? ink.floor : ink.edge);

    if (open) {
      clip(x, y, width, HEIGHT - 1, () =>
        room.thing({ ink, lit: false, pen: at(x, y), seconds })
      );
    }

    if (open && room.id === 'lab' && !needed.includes('model')) {
      pen(x + 45, y + 32, width - 45, 6, ink.room);
    }
  }
}

function Question<T extends string>({
  label,
  onPick,
  options,
  value,
}: {
  label: string;
  onPick: (value: T) => void;
  options: readonly { label: string; value: T }[];
  value: T;
}) {
  return (
    <div className='flex flex-col gap-1.5 sm:flex-row sm:items-center'>
      <span aria-hidden='true' className='w-52 shrink-0'>
        {label}
      </span>
      <Pills
        className='max-sm:-ml-3'
        label={label}
        onValueChange={onPick}
        options={options}
        value={value}
      />
    </div>
  );
}

export function SetupPicture() {
  const [answers, setAnswers] = useState<Parameters<typeof guideFor>[0]>({
    os: 'mac',
    run: 'ollama',
    where: 'here',
    who: 'me',
  });

  const { os, run, where, who } = questions;
  const across = useMediaQuery('(min-width: 48rem)') ? 4 : 2;
  const needed = roomsFor(answers);

  const shown =
    across === 4 ? rooms : rooms.filter(({ id }) => needed.includes(id));

  return (
    <div>
      <p>Say what you have, and the steps below are the ones you need.</p>
      <div className='mt-6 flex flex-col gap-3'>
        <Question
          {...os}
          onPick={(value) => setAnswers({ ...answers, os: value })}
          value={answers.os}
        />
        <Question
          {...run}
          onPick={(value) => setAnswers({ ...answers, run: value })}
          value={answers.run}
        />
        <Question
          {...who}
          onPick={(value) => setAnswers({ ...answers, who: value })}
          value={answers.who}
        />
        {answers.os !== 'server' && answers.who === 'me' && (
          <Question
            {...where}
            onPick={(value) => setAnswers({ ...answers, where: value })}
            value={answers.where}
          />
        )}
      </div>
      <div className='mt-8'>
        <Figure
          columns={across * WIDTH}
          draw={(easel) => draw(easel, shown, across, needed)}
          labels={shown.flatMap(({ id, name }, index) =>
            needed.includes(id)
              ? [
                  {
                    name,
                    width: 50,
                    x: (index % across) * WIDTH + 4,
                    y: 8 + Math.floor(index / across) * HEIGHT,
                  },
                ]
              : []
          )}
          rows={Math.ceil(shown.length / across) * HEIGHT + 6}
        />
      </div>
      <p aria-live='polite' className='mt-3 text-muted-foreground'>
        {privacyOf(answers)}
      </p>
      <Markdown>{guideFor(answers)}</Markdown>
    </div>
  );
}

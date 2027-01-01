import { useState } from 'react';

import { type Easel, Figure } from '../art/pixel-art';
import { STREET, along, dotted, drawCloud, drawRooms } from '../art/street';
import { modelTank, study } from '../art/things';
import { Choices } from './choices';

const TRIP = 4.4;

const LEG = 1.5;

const RETURN = 2.5;

type Route = 'hosted' | 'own' | 'search';

const routes: readonly { label: string; says: string; value: Route }[] = [
  {
    label: 'Your model',
    says: 'Your messages to the model stay on your computer.',
    value: 'own',
  },
  {
    label: 'Hosted model',
    says: 'The company that runs the model gets the chat.',
    value: 'hosted',
  },
  {
    label: 'Web search',
    says: 'Web search and other services you connect go over the internet. Your messages to the model don’t.',
    value: 'search',
  },
];

const indoors = [
  [46, 45],
  [85, 45],
  [85, 30],
] as const;

const outdoors = [
  [46, 45],
  [46, 59],
  [144, 59],
  [144, 28],
] as const;

const labels = [
  { name: 'Lab', width: 50, x: 3, y: 10 },
  { name: 'Your model', width: 50, x: 60, y: 10 },
  { center: true, name: 'Internet', width: 44, x: 122, y: 17 },
];

function envelope({ ink, pen }: Easel, x: number, y: number, color: string) {
  const left = Math.round(x) - 4;
  const top = Math.round(y) - 3;

  pen(left, top, 9, 7, ink.outline);
  pen(left + 1, top + 1, 7, 5, ink.white);

  for (const [dx, dy, width] of [
    [1, 1, 1],
    [7, 1, 1],
    [2, 2, 1],
    [6, 2, 1],
    [3, 3, 3],
  ] as const) {
    pen(left + dx, top + dy, width, 1, color);
  }
}

function lens({ ink, pen }: Easel, x: number, y: number) {
  const left = Math.round(x) - 4;
  const top = Math.round(y) - 4;

  pen(left + 1, top, 6, 6, ink.coral);
  pen(left, top + 1, 8, 4, ink.coral);
  pen(left + 1, top + 1, 6, 4, ink.white);
  pen(left + 7, top + 6, 1, 1, ink.outline);
  pen(left + 8, top + 7, 2, 1, ink.outline);
}

function draw(easel: Easel, route: Route, since: number) {
  const { ink, pen, posed, seconds } = easel;
  const hosted = route === 'hosted';
  const at = posed ? 1.2 : (seconds - since) % TRIP;

  drawRooms(easel, [
    { lit: false, paint: () => undefined },
    { lit: !hosted, paint: () => undefined },
  ]);

  drawCloud(pen, ink, 127, 12);

  if (route !== 'own') {
    for (const [index, to] of outdoors.slice(1).entries()) {
      dotted(pen, outdoors[index] ?? to, to, ink.coral);
    }
  }

  study({ ink, lit: true, pen: easel.at(0, 8), seconds });

  const unused = {
    ...ink,
    blue: ink.silver,
    coral: ink.silver,
    deepBlue: ink.steel,
    yellow: ink.silver,
  };

  modelTank({
    ink: hosted ? unused : ink,
    lit: !hosted && at > LEG && at < RETURN,
    pen: easel.at(57, 8),
    seconds: hosted ? 1 : seconds,
  });

  const back = at > RETURN && at < RETURN + LEG;
  const progress = back ? 1 - (at - RETURN) / LEG : at / LEG;

  if (route === 'search') {
    envelope(easel, 85, 31, ink.blue);
  }

  if (!back && at >= LEG) {
    return;
  }

  if (route === 'search') {
    lens(easel, ...along(outdoors, progress));

    return;
  }

  const sent = hosted ? ink.coral : ink.blue;

  envelope(
    easel,
    ...along(hosted ? outdoors : indoors, progress),
    back ? ink.yellow : sent
  );
}

export function MessagePicture() {
  const [{ route, since }, setTrip] = useState<{ route: Route; since: number }>(
    { route: 'own', since: 0 }
  );

  return (
    <div className='py-2'>
      <Figure
        columns={STREET}
        draw={(easel) => draw(easel, route, since)}
        labels={labels}
        rows={64}
      />
      <Choices
        className='min-h-21 sm:min-h-14'
        label='Where a message goes'
        onValueChange={(next) =>
          setTrip({ route: next, since: performance.now() / 1_000 })
        }
        options={routes}
        value={route}
      />
    </div>
  );
}

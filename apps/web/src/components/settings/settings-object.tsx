import { CELL, Outfit } from '@/components/ui/outfit';
import type { SettingsSection } from '@/lib/data/settings';
import type { Scene } from '@/scenes/scene';
import { useState } from 'react';

import { COLUMNS, ROWS, objects } from './objects';

const LIVELY_PACE = 3;

export function SettingsObject({
  empty = false,
  scene,
  section,
}: {
  empty?: boolean;
  scene: Scene | undefined;
  section: SettingsSection;
}) {
  const [lively, setLively] = useState(false);

  const name = scene?.outfit.name ?? 'plain';

  return (
    <svg
      aria-hidden='true'
      className='h-16 w-18 shrink-0 overflow-visible @2xl:h-24 @2xl:w-27'
      data-slot='settings-object'
      onPointerEnter={() => setLively(true)}
      onPointerLeave={() => setLively(false)}
      shapeRendering='crispEdges'
      viewBox={`0 0 ${COLUMNS * CELL} ${ROWS * CELL}`}
    >
      <Outfit
        key={name}
        look={{ name, pieces: objects[section](scene?.trimmings, empty) }}
        pace={lively ? LIVELY_PACE : 1}
      />
    </svg>
  );
}

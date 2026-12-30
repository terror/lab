import { LiveMark } from '@/components/ui/live-mark';
import { outfitFor } from '@/lib/feel/outfits';
import { sceneFor } from '@/scenes/scenes';
import { useState } from 'react';

export function SeasonalMark({ className }: { className?: string }) {
  const [day] = useState(() => new Date());

  return (
    <LiveMark
      className={className}
      outfit={outfitFor({
        day,
        milestone: null,
        picked: false,
        scene: sceneFor('auto', day),
      })}
    />
  );
}

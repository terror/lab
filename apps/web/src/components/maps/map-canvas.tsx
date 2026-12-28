import { useDark } from '@/lib/feel/dark';
import {
  LngLatBounds,
  Map,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useState } from 'react';

import type { Place } from './links';
import './map-canvas.css';

setWorkerUrl(workerUrl);

const STYLES = 'https://tiles.openfreemap.org/styles';

function pin(number: number) {
  const element = document.createElement('div');

  element.className =
    'flex size-6 items-center justify-center rounded-full bg-foreground text-xs font-medium text-background tabular-nums ring-2 ring-background';

  element.textContent = String(number);

  return element;
}

function draw(container: HTMLElement, places: readonly Place[], dark: boolean) {
  const bounds = new LngLatBounds();

  for (const { latitude, longitude } of places) {
    bounds.extend([longitude, latitude]);
  }

  const map = new Map({
    attributionControl: false,
    bounds,
    container,
    cooperativeGestures: true,
    fitBoundsOptions: { maxZoom: 15, padding: 48 },
    style: `${STYLES}/${dark ? 'dark' : 'positron'}`,
  });

  map.addControl(new NavigationControl({ showCompass: false }));

  for (const [index, { latitude, longitude }] of places.entries()) {
    new Marker({ element: pin(index + 1) })
      .setLngLat([longitude, latitude])
      .addTo(map);
  }

  return map;
}

export function MapCanvas({
  onFail,
  places,
}: {
  onFail: () => void;
  places: readonly Place[];
}) {
  const dark = useDark();
  const [container, setContainer] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!container) {
      return undefined;
    }

    try {
      const map = draw(container, places, dark);

      return () => map.remove();
    } catch {
      onFail();

      return undefined;
    }
  }, [container, dark, onFail, places]);

  return <div ref={setContainer} className='size-full' />;
}

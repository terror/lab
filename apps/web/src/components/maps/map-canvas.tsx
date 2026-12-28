import { useDark } from '@/lib/feel/dark';
import {
  type LngLatLike,
  LngLatBounds,
  Map,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useState } from 'react';

import type { Place, Route } from './links';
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

function drawLine(map: Map, line: number[][], color: string) {
  map.addSource('route', {
    data: {
      geometry: { coordinates: line, type: 'LineString' },
      properties: {},
      type: 'Feature',
    },
    type: 'geojson',
  });

  map.addLayer({
    id: 'route',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': 4 },
    source: 'route',
    type: 'line',
  });
}

function draw(
  container: HTMLElement,
  places: readonly Place[],
  route: Route | undefined,
  dark: boolean
) {
  const bounds = new LngLatBounds();

  for (const { latitude, longitude } of places) {
    bounds.extend([longitude, latitude]);
  }

  for (const point of route?.line ?? []) {
    bounds.extend(point as LngLatLike);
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

  if (route) {
    map.once('load', () =>
      drawLine(map, route.line, dark ? '#fafafa' : '#171717')
    );
  }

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
  route,
}: {
  onFail: () => void;
  places: readonly Place[];
  route?: Route;
}) {
  const dark = useDark();
  const [container, setContainer] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!container) {
      return undefined;
    }

    try {
      const map = draw(container, places, route, dark);

      return () => map.remove();
    } catch {
      onFail();

      return undefined;
    }
  }, [container, dark, onFail, places, route]);

  return <div ref={setContainer} className='size-full' />;
}

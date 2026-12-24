import { useState } from 'react';

type Glide = {
  arriving: boolean;
  place: 'chat' | 'home';
  top: () => number | undefined;
};

let origin: Glide | undefined;

export function holdGlide(glide: Glide) {
  origin = glide;

  return () => {
    if (origin === glide) {
      origin = undefined;
    }
  };
}

export function glideOrigin(place: Glide['place']) {
  return origin?.place === place ? undefined : origin?.top();
}

export function useArrivals(keys: string[], ready: boolean) {
  const [glided] = useState(() => origin?.arriving === true);
  const [initial, setInitial] = useState<Set<string>>();

  if (ready && initial === undefined) {
    setInitial(new Set(glided ? [] : keys));
  }

  return (key: string) => initial !== undefined && !initial.has(key);
}

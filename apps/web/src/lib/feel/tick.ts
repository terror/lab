const TICK_MS = 8;

export function tick() {
  if ('vibrate' in navigator) {
    navigator.vibrate(TICK_MS);
  }
}

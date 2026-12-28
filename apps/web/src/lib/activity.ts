const signs = ['pointermove', 'keydown', 'input'];

export function onActivity(listener: () => void) {
  for (const sign of signs) {
    window.addEventListener(sign, listener);
  }

  return () => {
    for (const sign of signs) {
      window.removeEventListener(sign, listener);
    }
  };
}

import { usePreference } from '@/lib/data/preferences';
import { FONT_SIZE } from '@lab/protocol/preferences';
import { useEffect, useSyncExternalStore } from 'react';

export function useFonts() {
  const [font] = usePreference('font');
  const [codeFont] = usePreference('codeFont');
  const [fontSize] = usePreference('fontSize');

  useEffect(() => {
    const root = document.documentElement;

    root.dataset.font = font;
    root.dataset.codeFont = codeFont;
    root.style.setProperty('--font-chosen', JSON.stringify(font));
    root.style.setProperty('--font-code-chosen', JSON.stringify(codeFont));
    root.style.fontSize = `${(fontSize / FONT_SIZE.default) * 100}%`;
  }, [codeFont, font, fontSize]);
}

function subscribeText(onChange: () => void) {
  const observer = new MutationObserver(onChange);

  observer.observe(document.documentElement, {
    attributeFilter: ['data-font', 'style'],
  });

  return () => observer.disconnect();
}

export function usePageText() {
  const family = useSyncExternalStore(
    subscribeText,
    () => getComputedStyle(document.documentElement).fontFamily
  );

  const size = useSyncExternalStore(subscribeText, () =>
    Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
  );

  return { family, size };
}

const SAMPLE = 'mmmmmwwwwwlllllii 0123456789';

export function hasFont(name: string) {
  const context = document.createElement('canvas').getContext('2d');

  if (!context) {
    return true;
  }

  const width = (family: string) => {
    context.font = `72px ${family}`;

    return context.measureText(SAMPLE).width;
  };

  return ['monospace', 'serif', 'sans-serif'].some(
    (fallback) =>
      width(`${JSON.stringify(name)}, ${fallback}`) !== width(fallback)
  );
}

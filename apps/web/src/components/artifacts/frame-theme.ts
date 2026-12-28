import beforeKitStyle from '@lab/app-kit/before-kit.css?raw';
import { appColors } from '@lab/app-kit/kit';
import kitStyle from '@lab/app-kit/kit.css?raw';
import { type TweakValues, tweakStyle } from '@lab/app-kit/tweaks';

const variables = [
  ...appColors,
  '--background',
  '--border',
  '--card',
  '--destructive',
  '--foreground',
  '--input',
  '--muted',
  '--muted-foreground',
  '--popover',
  '--popover-foreground',
  '--primary',
  '--primary-foreground',
  '--radius',
  '--ring',
  '--spark-blue',
  '--spark-blue-ink',
  '--spark-blue-wash',
  '--spark-coral',
  '--spark-coral-ink',
  '--spark-coral-wash',
  '--spark-yellow',
  '--spark-yellow-ink',
  '--spark-yellow-wash',
];

const INLINE_HEIGHT = 560;

const viewportHeight = /(?<=[\s:(,*/+'"`-])(\d*\.?\d+)[dls]?vh\b/g;

function inline(html: string) {
  return html.replace(
    viewportHeight,
    (_, share: string) => `${(Number(share) * INLINE_HEIGHT) / 100}px`
  );
}

export type FrameView = {
  dark: boolean;
  fill: boolean;
  kit?: number;
  tweaks?: TweakValues;
};

export function frameTheme(
  html: string,
  { dark, tweaks }: Pick<FrameView, 'dark' | 'tweaks'>
) {
  const style = getComputedStyle(document.documentElement);

  const values = variables
    .map((name) => `${name}:${style.getPropertyValue(name).trim()}`)
    .join(';');

  return `:root{${values};color-scheme:${dark ? 'dark' : 'light'};${tweakStyle(html, tweaks)}}`;
}

const icons = '<script src="/frame/vendor/icons.js"></script>';

export function framed(html: string, { dark, fill, kit, tweaks }: FrameView) {
  const size = fill ? '' : ':root:root{height:auto!important}';
  const style = kit === undefined ? beforeKitStyle : kitStyle;
  const script = kit !== undefined && html.includes('data-lucide') ? icons : '';

  return `<style id="lab-theme">${frameTheme(html, { dark, tweaks })}</style><style>${style}${size}</style>${script}${fill ? html : inline(html)}`;
}

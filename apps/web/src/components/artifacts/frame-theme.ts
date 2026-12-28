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

const base = [
  'body{margin:0;background:transparent;color:var(--foreground);font-family:system-ui,sans-serif}',
  ':root{accent-color:var(--primary)}',
  ':where(button,input,select,textarea){font:inherit;color:inherit}',
  ':where(button,input:not([type=checkbox],[type=radio],[type=range],[type=color],[type=file]),select,textarea){box-sizing:border-box;border:1px solid var(--input);border-radius:calc(var(--radius)*.8);background:transparent;padding:.375rem .625rem;font-size:.875rem;line-height:1.25rem}',
  ':where(button,input[type=submit],input[type=button],input[type=reset]){cursor:pointer;font-weight:500;transition:background-color .12s}',
  ':where(button,input[type=submit],input[type=button],input[type=reset]):where(:hover){background:var(--muted)}',
  ':where(button,input,select,textarea):where(:disabled){cursor:default;opacity:.5}',
  ':where(input,textarea)::placeholder{color:var(--muted-foreground)}',
  ':where(:focus-visible){outline:2px solid var(--ring);outline-offset:2px}',
].join('');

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
  const style = kit === undefined ? base : kitStyle;
  const script = kit !== undefined && html.includes('data-lucide') ? icons : '';

  return `<style id="lab-theme">${frameTheme(html, { dark, tweaks })}</style><style>${style}${size}</style>${script}${fill ? html : inline(html)}`;
}

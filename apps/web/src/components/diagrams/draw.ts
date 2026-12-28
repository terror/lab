import type { Size } from '@/components/ui/pan-zoom-view';
import type { MermaidConfig } from 'mermaid';

export type Drawing = { id: string; size: Size; svg: string };

const TEXT_SCALE = 0.875;

const palettes = {
  dark: {
    cluster: '#1c1c1c',
    edge: '#8f8f8f',
    label: '#171717',
    line: '#4a4a4a',
    node: '#2b2b2b',
    text: '#fafafa',
  },
  light: {
    cluster: '#efefef',
    edge: '#737373',
    label: '#f5f5f5',
    line: '#cfcfcf',
    node: '#ffffff',
    text: '#171717',
  },
};

const ROUNDED = `
  .cluster rect { rx: 12px; ry: 12px; }
  .node rect.basic:not([rx]), .node rect.basic[rx='0'], rect.actor { rx: 8px; ry: 8px; }
`;

type Look = { dark: boolean; family: string; size: number };

function config({ dark, family, size }: Look): MermaidConfig {
  const { cluster, edge, label, line, node, text } =
    palettes[dark ? 'dark' : 'light'];

  return {
    fontFamily: family,
    look: 'classic',
    securityLevel: 'strict',
    startOnLoad: false,
    suppressErrorRendering: true,
    theme: dark ? 'dark' : 'neutral',
    themeCSS: ROUNDED,
    themeVariables: {
      actorBkg: node,
      actorBorder: line,
      actorTextColor: text,
      clusterBkg: cluster,
      clusterBorder: line,
      edgeLabelBackground: label,
      fontFamily: family,
      fontSize: `${size * TEXT_SCALE}px`,
      lineColor: edge,
      mainBkg: node,
      nodeBorder: line,
      nodeTextColor: text,
      signalColor: edge,
      signalTextColor: text,
      textColor: text,
      titleColor: text,
      useGradient: false,
    },
  };
}

let drawings = 0;

export async function draw(code: string, look: Look): Promise<Drawing> {
  const { default: mermaid } = await import('mermaid');

  drawings += 1;

  const id = `lab-diagram-${drawings}`;

  await document.fonts
    .load(`${look.size}px ${look.family}`, code)
    .catch(() => []);

  mermaid.initialize(config(look));

  const { svg: markup } = await mermaid.render(id, code);

  const svg = new DOMParser()
    .parseFromString(markup, 'text/html')
    .querySelector('svg');

  const [, , width = 0, height = 0] = (svg?.getAttribute('viewBox') ?? '')
    .split(/[\s,]+/)
    .map(Number);

  if (!svg || !(width > 0) || !(height > 0)) {
    throw new Error('The diagram is empty');
  }

  svg.style.removeProperty('max-width');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));

  return {
    id,
    size: { height, width },
    svg: new XMLSerializer().serializeToString(svg),
  };
}

const PIXELS = 3;

export async function paint({ size, svg }: Drawing, background: string) {
  const image = new Image();

  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

  await image.decode();

  const canvas = document.createElement('canvas');

  canvas.width = Math.ceil(size.width * PIXELS);
  canvas.height = Math.ceil(size.height * PIXELS);

  const context = canvas.getContext('2d');

  if (!context) {
    throw new Error('The diagram could not be painted');
  }

  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('The diagram could not be saved'));
      }
    }, 'image/png');
  });
}

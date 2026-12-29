export type Point = { x: number; y: number };

export type Size = { height: number; width: number };

export type Frame = Size & { edge?: number; top?: number };

export type View = Point & { scale: number };

const EDGE = 16;

const TOP = 48;

const MAX_HEIGHT = 480;

const MAX_SCALE = 4;

function room({ edge = EDGE, height, top = TOP, width }: Frame) {
  return {
    edge,
    height: Math.max(1, height - top - edge),
    top,
    width: Math.max(1, width - 2 * edge),
  };
}

function fitScale(content: Size, frame: Frame) {
  const { height, width } = room(frame);

  return Math.min(1, width / content.width, height / content.height);
}

function place(offset: number, content: number, start: number, space: number) {
  return content <= space
    ? start + (space - content) / 2
    : Math.min(start, Math.max(offset, start + space - content));
}

export function settle(view: View, content: Size, frame: Frame): View {
  const smallest = fitScale(content, frame);

  const scale = Math.min(MAX_SCALE, Math.max(smallest, view.scale));

  const { edge, height, top, width } = room(frame);

  return {
    scale,
    x: place(view.x, content.width * scale, edge, width),
    y: place(view.y, content.height * scale, top, height),
  };
}

export function fit(content: Size, frame: Frame) {
  return settle({ scale: 0, x: 0, y: 0 }, content, frame);
}

export function fittedHeight(content: Size, width: number) {
  const scale = Math.min(1, Math.max(1, width - 2 * EDGE) / content.width);

  return Math.min(MAX_HEIGHT, content.height * scale + TOP + EDGE);
}

export function zoomAt(view: View, { x, y }: Point, factor: number): View {
  const scale = Math.min(MAX_SCALE, view.scale * factor);

  const ratio = scale / view.scale;

  return { scale, x: x - (x - view.x) * ratio, y: y - (y - view.y) * ratio };
}

export function pan(view: View, { x, y }: Point): View {
  return { ...view, x: view.x + x, y: view.y + y };
}

export function atLimit({ scale }: View) {
  return scale >= MAX_SCALE;
}

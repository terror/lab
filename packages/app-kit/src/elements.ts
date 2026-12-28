const tags = /<\/?script\b[^<>]*>/gi;

export type ScriptElement = {
  code: string;
  end: number;
  start: number;
  tag: string;
};

export function scriptElements(html: string) {
  const elements = new Array<ScriptElement>();

  let open: Pick<ScriptElement, 'start' | 'tag'> | undefined;

  for (const { 0: tag, index } of html.matchAll(tags)) {
    if (!tag.startsWith('</')) {
      open ??= { start: index + tag.length, tag };
    } else if (open) {
      elements.push({
        ...open,
        code: html.slice(open.start, index),
        end: index,
      });

      open = undefined;
    }
  }

  return elements;
}

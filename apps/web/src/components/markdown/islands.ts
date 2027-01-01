import { PENDING_LINK, cited } from '@lab/sdk/citations';

export type BlockProps = { code: string; isIncomplete: boolean };

type Fence = {
  code: string[];
  language: string;
  marker: string;
  prefix: string;
};

function openFence(line: string): Fence | undefined {
  const [, prefix, marker, language] =
    /^([ \t>]*)(`{3,}|~{3,})[ \t]*([^\s`]*)[^`]*$/.exec(line) ?? [];

  return prefix === undefined || marker === undefined || language === undefined
    ? undefined
    : { code: [], language, marker, prefix };
}

function closes(line: string, { marker }: Fence) {
  return (
    /^[ \t>]*(`{3,}|~{3,})[ \t]*$/.exec(line)?.[1]?.startsWith(marker) ?? false
  );
}

function withoutPrefix(line: string, { prefix }: Fence) {
  return line.startsWith(prefix) ? line.slice(prefix.length) : line.trimStart();
}

function citeLinks(line: string, writing: boolean) {
  return line.replace(
    /\\.|(`+).*?\1|!?\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))*)(\)|$)/g,
    (
      match: string,
      _ticks: string | undefined,
      text: string | undefined,
      href: string | undefined,
      end: string | undefined
    ) => {
      if (
        text === undefined ||
        href === undefined ||
        match.startsWith('!') ||
        (!end && !writing)
      ) {
        return match;
      }

      const target = end ? href : PENDING_LINK;

      return cited(text, target)
        ? `:cite[${text.trim()}]{href="${target.replace(/["\\]/g, '\\$&')}"}`
        : match;
    }
  );
}

function keepBreak(line: string) {
  return line.trim() === '' || line.endsWith('\\') ? line : `${line}  `;
}

export function toIslands(
  markdown: string,
  { blocks, streaming }: { blocks: string[]; streaming: boolean }
) {
  const lines = markdown.split('\n');
  const result: string[] = [];

  let fence: Fence | undefined;
  let count = 0;

  const endBlock = (
    { code, language, prefix }: Fence,
    isIncomplete: boolean
  ) => {
    const data = { code: code.join('\n'), id: `${count}`, isIncomplete };

    count += 1;

    result.push(
      `${prefix}~~~island-${language}`,
      `${prefix}${JSON.stringify(data)}`,
      `${prefix}~~~`
    );
  };

  for (const [index, line] of lines.entries()) {
    const last = index === lines.length - 1;

    if (!fence) {
      fence = openFence(line);

      if (!fence) {
        if (streaming && last && /^\s*(-+|=+)\s*$/.test(line)) {
          break;
        }

        const text = citeLinks(line, streaming && last);

        result.push(last ? text : keepBreak(text));
      } else if (!blocks.includes(fence.language)) {
        result.push(line);
      }

      continue;
    }

    const block = blocks.includes(fence.language);
    const closed = closes(line, fence);

    if (!block) {
      result.push(line);
    } else if (closed) {
      endBlock(fence, false);
    } else {
      fence.code.push(withoutPrefix(line, fence));
    }

    if (closed) {
      fence = undefined;
    }
  }

  if (fence && blocks.includes(fence.language)) {
    endBlock(fence, streaming);
  }

  return result.join('\n');
}

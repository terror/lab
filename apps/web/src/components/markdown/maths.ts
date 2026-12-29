const formulas =
  /(?<=^|\n)[ \t>]*(`{3,}|~{3,})[\s\S]*?(?:\n[ \t>]*\1[`~]*[ \t]*(?=\n|$)|$)|(`+)[\s\S]*?\2|(?<=^|\n)([ \t]*)(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])[ \t]*(?=\n|$)|\$\$[\s\S]*?\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\\.|\$(?=[^\s$])((?:\\.|[^$\\\n])*?(?:\\.|[^\s$\\]))\$(?!\d)/g;

export function withMaths(markdown: string, inline: '$' | '$$') {
  return markdown.replace(
    formulas,
    (
      match: string,
      _fence: string | undefined,
      _ticks: string | undefined,
      indent: string | undefined,
      dollars: string | undefined,
      brackets: string | undefined,
      ...within: (string | undefined)[]
    ) => {
      const block = dollars ?? brackets;

      if (block !== undefined) {
        return ['$$', block.trim(), '$$']
          .map((line) => `${indent}${line}`)
          .join('\n');
      }

      const formula = within.slice(0, 3).find((found) => found !== undefined);

      return formula === undefined
        ? match
        : `${inline}${formula.trim()}${inline}`;
    }
  );
}

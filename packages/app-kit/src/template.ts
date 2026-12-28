export function fillTemplate(template: string, values: Record<string, string>) {
  return template.replaceAll(/\{\{(\w+)\}\}/g, (placeholder, name: string) => {
    const value = values[name];

    if (value === undefined) {
      throw new Error(`Nothing fills ${placeholder}`);
    }

    return value;
  });
}

export function callScript(
  files: readonly string[],
  name: string,
  options: object = {}
) {
  const json = JSON.stringify(options).replaceAll('<', '\\u003c');

  return ['(() => {', ...files, `${name}(${json});`, '})();'].join('\n');
}

export function scriptElement(code: string) {
  return `<script>${code.replaceAll(/<\/script/gi, '<\\/script')}</script>`;
}

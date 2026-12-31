const leading = /^Use the “([^\n]+)” skill\.(?:\n\n|$)/;

export function withSkill(skill: string | undefined, text: string) {
  return [skill === undefined ? '' : `Use the “${skill}” skill.`, text]
    .filter(Boolean)
    .join('\n\n');
}

export function splitSkill(content: string) {
  const match = leading.exec(content);

  return { skill: match?.[1], text: content.slice(match?.[0].length ?? 0) };
}

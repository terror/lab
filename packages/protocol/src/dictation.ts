export function dictated(draft: string, spoken: string, text: string) {
  if (spoken && draft.endsWith(spoken)) {
    return `${draft.slice(0, -spoken.length)}${text}`;
  }

  const index = spoken ? draft.lastIndexOf(`${spoken}\n\n`) : -1;

  if (index >= 0) {
    return `${draft.slice(0, index)}${text}${draft.slice(index + spoken.length)}`;
  }

  return [draft.trimEnd(), text].filter(Boolean).join(' ');
}

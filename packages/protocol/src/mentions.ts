export const LAB_MENTION = '@Lab';

const mention = /((?<![\w@.+-])@lab(?![\w-]|\.\w))/i;

export function asksLab(text: string) {
  return text
    .split('\n')
    .some((line) => !line.startsWith('>') && mention.test(line));
}

export function toggleLab(text: string) {
  return asksLab(text)
    ? text.replace(new RegExp(`${mention.source} ?`, 'gi'), '')
    : `${LAB_MENTION} ${text}`;
}

export function splitMentions(text: string) {
  return text
    .split(mention)
    .map((part, index) => ({ mention: index % 2 === 1, text: part }))
    .filter((part) => part.text !== '');
}

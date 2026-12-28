export const LAB_MENTION = '@Lab';

const mention = /(?:^|[^\w@.+-])@lab(?![\w-]|\.\w)/i;

export function asksLab(text: string) {
  return text
    .split('\n')
    .some((line) => !line.startsWith('>') && mention.test(line));
}

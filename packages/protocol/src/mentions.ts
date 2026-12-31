const LAB = 'Lab';

export const LAB_MENTION = `@${LAB}`;

function mentionOf(names: readonly string[]) {
  const any = names
    .toSorted((a, b) => b.length - a.length)
    .map((name) => name.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'))
    .join('|');

  return new RegExp(
    `((?<![\\p{L}\\p{N}_@.+-])@(?:${any})(?![\\p{L}\\p{N}_-]|\\.[\\p{L}\\p{N}_]))`,
    'iu'
  );
}

const labMention = mentionOf([LAB]);

function ownLines(text: string) {
  return text.split('\n').filter((line) => !line.startsWith('>'));
}

export function asksLab(text: string) {
  return ownLines(text).some((line) => labMention.test(line));
}

export function askLab(text: string) {
  return asksLab(text) ? text : `${LAB_MENTION} ${text}`;
}

export function toggleLab(text: string) {
  return asksLab(text)
    ? text.replace(new RegExp(`${labMention.source} ?`, 'giu'), '')
    : askLab(text);
}

export function splitMentions(text: string, names: readonly string[] = []) {
  const known = [LAB, ...names.filter(Boolean)];

  return text
    .split(mentionOf(known))
    .map((part, index) => ({
      name:
        index % 2 === 1
          ? known.find(
              (name) => `@${name}`.toLowerCase() === part.toLowerCase()
            )
          : undefined,
      text: part,
    }))
    .filter((part) => part.text !== '');
}

export function named<T extends { name: string }>(
  text: string,
  things: readonly T[]
) {
  const names = new Set(
    splitMentions(
      text,
      things.map(({ name }) => name)
    ).flatMap((part) => (part.name ? [part.text.slice(1).toLowerCase()] : []))
  );

  return things.filter(({ name }) => names.has(name.toLowerCase()));
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? '';
}

export function labeled<T extends { name: string }>(people: readonly T[]) {
  return people.map((person) => {
    const label = firstName(person.name);

    const alike = people.filter(({ name }) => firstName(name) === label);

    return { ...person, label: alike.length > 1 ? person.name.trim() : label };
  });
}

export function mentioned<T extends { name: string }>(
  text: string,
  people: readonly T[]
) {
  const known = labeled(people);

  const labels = known.map(({ label }) => label);

  const names = new Set(
    ownLines(text).flatMap((line) =>
      splitMentions(line, labels).map(({ name }) => name)
    )
  );

  return known.filter(({ label }) => names.has(label));
}

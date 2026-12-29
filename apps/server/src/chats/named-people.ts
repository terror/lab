import { arr, str } from '@lab/harness';

import { workspacePeople } from './sharing';

const PEOPLE_LIMIT = 50;

const PERSON_LENGTH = 200;

type Person = { id: string; name: string };

export const peopleParameter = arr(
  str({
    description: 'The name of someone who uses this Lab.',
    maxLength: PERSON_LENGTH,
    minLength: 1,
  }),
  { maxItems: PEOPLE_LIMIT, minItems: 1 }
);

const list = new Intl.ListFormat('en');

export const nameList = (people: readonly Person[]) =>
  list.format(people.map(({ name }) => name));

function findPerson(people: readonly Person[], name: string) {
  const wanted = name.trim().toLowerCase();

  const called = (read: (person: Person) => string | undefined) =>
    people.filter((person) => read(person)?.toLowerCase() === wanted);

  const [found, ...others] =
    [
      called((person) => person.name),
      called((person) => person.name.split(' ')[0]),
    ].find((matches) => matches.length > 0) ?? [];

  return others.length > 0 ? undefined : found;
}

export async function namedPeople(ownerId: string, names: readonly string[]) {
  const others = (await workspacePeople()).filter(({ id }) => id !== ownerId);

  if (others.length === 0) {
    return { problem: 'Nobody else uses this Lab yet.' };
  }

  const chosen = names.map((name) => findPerson(others, name));

  const unknown = names
    .filter((_, index) => !chosen[index])
    .map((name) => `"${name}"`);

  if (unknown.length > 0) {
    return {
      problem: `No one person here is called ${list.format(unknown)}. The others who use this Lab are ${nameList(others)}.`,
    };
  }

  return { people: others.filter((person) => chosen.includes(person)) };
}

export function changedPeople<T extends Person>(
  current: readonly T[],
  picked: readonly T[],
  shared: boolean
) {
  const kept = current.filter(
    (person) => !picked.some(({ id }) => id === person.id)
  );

  return shared ? [...kept, ...picked] : kept;
}

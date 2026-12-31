import { arr, str } from '@lab/harness';

import { PEOPLE_LIMIT, workspacePeople } from './sharing';

const PERSON_LENGTH = 200;

export type Person = { id: string; name: string };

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

// People choose their own names, so one that fits two of them picks nobody.
function findPerson(people: readonly Person[], name: string) {
  const wanted = name.trim().toLowerCase();

  const [found, ...others] = people.filter(({ name: whole }) =>
    [whole, whole.split(' ')[0]].some((each) => each?.toLowerCase() === wanted)
  );

  return others.length > 0 ? undefined : found;
}

export function pickPeople(
  others: readonly Person[],
  names: readonly string[]
) {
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

export async function namedPeople(ownerId: string, names: readonly string[]) {
  const others = (await workspacePeople()).filter(({ id }) => id !== ownerId);

  return others.length === 0
    ? { problem: 'Nobody else uses this Lab yet.' }
    : pickPeople(others, names);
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

import { arr, str } from '@lab/harness';
import { HTTPException } from 'hono/http-exception';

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

export const list = new Intl.ListFormat('en');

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

function pickPeople(others: readonly Person[], names: readonly string[]) {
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

export async function pickPerson(
  ownerId: string,
  name: string,
  {
    members,
    shared,
    thing,
  }: {
    members: () => Promise<readonly Person[]>;
    shared: boolean;
    thing: 'app' | 'chat';
  }
) {
  if (shared) {
    const { people, problem } = await namedPeople(ownerId, [name]);

    if (!people) {
      throw new HTTPException(400, { message: problem });
    }

    return people;
  }

  const current = await members();

  const { people } = pickPeople(current, [name]);

  if (!people) {
    throw new HTTPException(404, {
      message:
        current.length > 0
          ? `You share this ${thing} with ${nameList(current)}. None of them is the only one called “${name}”.`
          : `You don’t share this ${thing} with anyone`,
    });
  }

  return people;
}

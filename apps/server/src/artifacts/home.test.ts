import { expect, test } from 'bun:test';

import { artifactChat, call, settle } from '../../test/client';
import { type Person, person } from '../../test/people';

async function home({ headers }: Person) {
  return (await call(headers, 'GET', '/conversations/home')).body.apps;
}

test('apps stay on the home screen while they can be opened, and shared ones arrive there', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await artifactChat(owner.headers);

  await settle(id);

  const path = `/conversations/${id}/artifacts/bar`;

  const share = (people: Person[]) =>
    call(owner.headers, 'PUT', `${path}/people`, {
      people: people.map((one) => one.id),
    });

  const before = await home(owner);

  await call(owner.headers, 'PUT', `${path}/home`);
  await call(owner.headers, 'PUT', `${path}/home`);
  await share([member]);

  const added = [await home(owner), await home(member)];

  await call(member.headers, 'DELETE', `${path}/home`);
  await share([member]);

  const removed = await home(member);

  await call(member.headers, 'PUT', `${path}/home`);
  await share([]);

  const app = {
    artifactId: 'bar',
    conversationId: id,
    place: null,
    title: 'Baz',
  };

  expect({ added, before, removed, unshared: await home(member) }).toEqual({
    added: [[app], [app]],
    before: [],
    removed: [],
    unshared: [],
  });
});

test('where apps sit on the home page is kept for each person', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await artifactChat(owner.headers);

  await settle(id);

  const path = `/conversations/${id}/artifacts/bar`;

  await call(owner.headers, 'PUT', `${path}/home`);
  await call(owner.headers, 'PUT', `${path}/people`, { people: [member.id] });

  const place = { height: 2, width: 3, x: -2, y: -1 };

  await call(owner.headers, 'PATCH', '/conversations/home', {
    apps: [{ artifactId: 'bar', conversationId: id, place }],
  });

  const app = { artifactId: 'bar', conversationId: id, title: 'Baz' };

  expect([await home(owner), await home(member)]).toEqual([
    [{ ...app, place }],
    [{ ...app, place: null }],
  ]);
});

import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { SideStart } from './side-start';

function open() {
  return renderWithQuery(
    <SideStart
      after={3}
      answer={undefined}
      id={1}
      model={undefined}
      onQuotesChange={() => undefined}
      onStarted={() => undefined}
      quotes={[]}
    />
  );
}

test('a side chat closed while it starts keeps only the files it didn’t send', async () => {
  const started = Promise.withResolvers<Response>();

  stubFetch((_url, init) =>
    init?.method === 'POST'
      ? started.promise
      : Response.json({ default: null, models: [] })
  );

  const { client, screen } = await open();

  const attach = async (name: string) => {
    await userEvent.upload(
      document.querySelector('input[type=file]') ?? document.body,
      new File([name], name, { type: 'text/plain' })
    );

    await expect
      .element(screen.getByRole('button', { name: `Remove ${name}` }))
      .toBeVisible();
  };

  await attach('foo.txt');
  await screen.getByRole('button', { name: 'Send' }).click();
  await attach('bar.txt');
  await screen.unmount();

  started.resolve(Response.json({ id: 2 }, { status: 201 }));

  await expect.poll(() => client.isMutating()).toBe(0);

  const { screen: again } = await open();

  expect(
    again
      .getByRole('button', { name: /^Remove / })
      .elements()
      .map((button) => button.getAttribute('aria-label'))
  ).toEqual(['Remove bar.txt']);
});

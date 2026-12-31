import { expect, test } from 'vitest';

test.each(['/api/foo?bar=baz', '/frame'])(
  'a request to %s that nothing stubs fails by name',
  async (path) => {
    const response = await fetch(path);

    expect([response.status, await response.json()]).toEqual([
      500,
      { error: `Nothing stubs GET ${path}` },
    ]);
  }
);

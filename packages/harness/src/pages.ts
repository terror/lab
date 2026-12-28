import type { Cursor, Page } from '@earendil-works/pi-durable';

export async function* pages<T>(
  read: (cursor?: Cursor) => Promise<Page<T, Cursor>>
) {
  let cursor: Cursor | undefined;

  do {
    const page = await read(cursor);

    yield page.items;

    cursor = page.next;
  } while (cursor !== undefined);
}

import { File } from 'expo-file-system';

import { call, client } from './client';

export async function upload(document: File, thumbnail?: string) {
  const { id } = await call(
    client().uploads.$post({
      form: {
        document: document as unknown as globalThis.File,
        ...(thumbnail !== undefined && {
          thumbnail: new File(thumbnail) as unknown as globalThis.File,
        }),
      },
    })
  );

  return id;
}

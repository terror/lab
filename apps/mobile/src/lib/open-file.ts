import { useMutation } from '@tanstack/react-query';
import { Directory, File, Paths } from 'expo-file-system';
import { Alert } from 'react-native';

import { call, client } from './client';
import { onServerChange } from './server';

export type SentFile = { name: string; uploadId?: string };

const folder = new Directory(Paths.cache, 'files');

onServerChange(() => {
  if (folder.exists) {
    folder.delete();
  }
});

async function latest(chatId: number, { name, uploadId }: Required<SentFile>) {
  if (!/\.(docx|pptx|xlsx)$/i.test(name)) {
    return uploadId;
  }

  const { documents } = await call(
    client().conversations[':id'].documents.$get({
      param: { id: String(chatId) },
    })
  );

  return (
    documents.find(({ original }) => original === uploadId)?.uploadId ??
    uploadId
  );
}

async function download(id: string, name: string) {
  const directory = new Directory(folder, id);

  directory.create({ idempotent: true, intermediates: true });

  const file = new File(directory, name.replaceAll('/', '-'));

  if (file.exists) {
    return file;
  }

  const url = client().uploads[':id'].$url({ param: { id } }).href;

  return File.downloadFileAsync(url, file).catch((error: unknown) => {
    throw new Error(`Couldn’t load ${name}. Try again.`, { cause: error });
  });
}

export function useOpenFile(chatId: number) {
  return useMutation({
    mutationFn: async (sent: Required<SentFile>) => {
      const file = await download(await latest(chatId, sent), sent.name);

      await File.preview(file);
    },
    onError: ({ message }) => Alert.alert(message),
  });
}

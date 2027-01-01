import { assertNever } from '@lab/protocol/assert';
import {
  attachmentLimitMessage,
  checkText,
  decodeText,
  shortName,
  textLimit,
  tooMuchText,
} from '@lab/protocol/attachments';
import { ATTACHMENT_LIMIT } from '@lab/protocol/lengths';
import { useMutation } from '@tanstack/react-query';
import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Alert } from 'react-native';

import { type DraftKey, readDraft, writeDraft } from './drafts';
import { takeIn } from './intake';
import { readPdf } from './pdf';
import { choosePhotos, readPhoto, takePhoto } from './photos';

export type Source = 'camera' | 'files' | 'photos';

type Picked = {
  fileName?: string | null;
  mimeType?: string;
  name?: string;
  uri: string;
};

const limit = textLimit(undefined);

function pick(source: Source, room: number) {
  switch (source) {
    case 'camera':
      return takePhoto();
    case 'files':
      return getDocumentAsync({ multiple: true });
    case 'photos':
      return choosePhotos(room);
    default:
      return assertNever(source);
  }
}

async function readText(name: string, file: File) {
  if (/\.(docx?|pptx?|xlsx?)$/i.test(name)) {
    throw new Error(
      `Couldn’t attach ${name}. Attach Word, Excel and PowerPoint files in your browser for now.`
    );
  }

  if (file.size > limit.chars * 4) {
    throw new Error(tooMuchText(name, limit));
  }

  const text = decodeText(await file.bytes());

  if (text === undefined) {
    throw new Error(
      `Couldn’t read ${name} as text. Attach text files, PDFs or images.`
    );
  }

  checkText(name, text, limit);

  return { name, text, type: 'file' as const };
}

async function read(
  { fileName, mimeType = '', name: given, uri }: Picked,
  room: number
) {
  const name = shortName(given ?? fileName ?? 'Photo');
  const file = new File(uri);

  try {
    if (given === undefined || /^image\/(?!svg)/.test(mimeType)) {
      return { files: [await readPhoto(name, uri)], name };
    }

    return {
      files: /\.pdf$/i.test(name)
        ? await readPdf(name, file, limit, room)
        : [await readText(name, file)],
      name,
    };
  } finally {
    file.delete();
  }
}

export function useAttach(key: DraftKey) {
  return useMutation({
    mutationFn: async (source: Source) => {
      const room = ATTACHMENT_LIMIT - readDraft(key).attachments.length;

      if (room <= 0) {
        throw new Error(attachmentLimitMessage);
      }

      const { assets } = await pick(source, room);

      return takeIn(
        await Promise.allSettled(
          (assets ?? []).map((picked: Picked) => read(picked, room))
        ),
        room
      );
    },
    onError: ({ message }) => Alert.alert(message),
    onSuccess: ({ files, problem }) => {
      writeDraft(key, {
        attachments: [...readDraft(key).attachments, ...files],
      });

      if (problem) {
        Alert.alert(problem);
      }
    },
  });
}

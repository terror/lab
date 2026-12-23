import type { Shared } from '@lab/client/phone';
import { DOCUMENT_BYTES } from '@lab/server/lengths';
import { File } from 'expo-file-system';
import { useRouter } from 'expo-router';
import { clearSharedPayloads, getSharedPayloads } from 'expo-sharing';
import { useEffect } from 'react';

async function read(uri: string, mimeType: string) {
  const file = new File(uri);

  if (file.size > DOCUMENT_BYTES) {
    throw new Error(
      `Couldn’t attach ${file.name} because it’s too large. Try a smaller file.`
    );
  }

  return { data: await file.base64(), mimeType, name: file.name };
}

export async function takeShared(): Promise<Shared> {
  const payloads = getSharedPayloads();

  const words = payloads.filter(
    ({ shareType }) => shareType === 'text' || shareType === 'url'
  );

  try {
    return {
      files: await Promise.all(
        payloads
          .filter((payload) => !words.includes(payload))
          .map(({ mimeType = '', value }) => read(value, mimeType))
      ),
      text: words.map(({ value }) => value).join('\n'),
    };
  } finally {
    clearSharedPayloads();
  }
}

export function useWaitingShare() {
  const router = useRouter();

  useEffect(() => {
    if (getSharedPayloads().length > 0) {
      router.push(`/new?shared=${Date.now()}`);
    }
  }, [router]);
}

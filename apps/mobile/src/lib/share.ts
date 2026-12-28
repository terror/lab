import type { Shared } from '@lab/client/phone';
import { DOCUMENT_BYTES } from '@lab/protocol/lengths';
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

export async function takeShared(): Promise<{
  failures: string[];
  shared: Shared;
}> {
  const payloads = getSharedPayloads();

  const words = payloads.filter(
    ({ shareType }) => shareType === 'text' || shareType === 'url'
  );

  const results = await Promise.allSettled(
    payloads
      .filter((payload) => !words.includes(payload))
      .map(({ mimeType = '', value }) => read(value, mimeType))
  );

  clearSharedPayloads();

  return {
    failures: results
      .filter((result) => result.status === 'rejected')
      .map(({ reason }) =>
        reason instanceof Error ? reason.message : String(reason)
      ),
    shared: {
      files: results
        .filter((result) => result.status === 'fulfilled')
        .map(({ value }) => value),
      text: words.map(({ value }) => value).join('\n'),
    },
  };
}

export function useWaitingShare() {
  const router = useRouter();

  useEffect(() => {
    if (getSharedPayloads().length > 0) {
      router.push(`/new?shared=${Date.now()}`);
    }
  }, [router]);
}

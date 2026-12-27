import { schema } from '@lab/db';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { db } from '../core/db';
import { report } from '../core/report';
import { apiKey } from '../models/credentials';

const URL = 'https://ai-gateway.vercel.sh/v4/ai/transcription-model';

const PROVIDER = 'vercel-ai-gateway';

const MODEL = 'openai/gpt-transcribe';

const DOLLARS_PER_SECOND = 0.000075;

const BYTES_PER_SECOND = 4_000;

const TIMEOUT_MS = 60_000;

const resultSchema = z.object({
  durationInSeconds: z.number().nullish(),
  text: z.string(),
});

export async function canTranscribe() {
  return (await apiKey(PROVIDER)) !== undefined;
}

async function request(key: string, audio: File, mediaType: string) {
  const response = await fetch(URL, {
    body: JSON.stringify({
      audio: Buffer.from(await audio.arrayBuffer()).toString('base64'),
      mediaType,
    }),
    headers: {
      'ai-gateway-protocol-version': '0.0.1',
      'ai-model-id': MODEL,
      'ai-transcription-model-specification-version': '4',
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
    },
    method: 'POST',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(
      `Transcription failed (${response.status}): ${await response.text()}`
    );
  }

  return resultSchema.parse(await response.json());
}

async function recordDictation(ownerId: string, seconds: number) {
  await db.insert(schema.usageEvent).values({
    cacheRead: 0,
    cacheWrite: 0,
    cost: Math.ceil(seconds) * DOLLARS_PER_SECOND,
    createdAt: new Date(),
    input: 0,
    kind: 'dictation',
    model: MODEL,
    output: 0,
    ownerId,
    provider: PROVIDER,
  });
}

export async function transcribe(
  ownerId: string,
  audio: File,
  mediaType: string
) {
  const key = await apiKey(PROVIDER);

  if (key === undefined) {
    throw new HTTPException(409, {
      message:
        'Dictation needs a Vercel AI Gateway key. The admin can add one in Settings → Providers.',
    });
  }

  try {
    const { durationInSeconds, text } = await request(key, audio, mediaType);

    await recordDictation(
      ownerId,
      durationInSeconds ?? audio.size / BYTES_PER_SECOND
    ).catch(report);

    return text.trim();
  } catch (error) {
    report(error);

    throw new HTTPException(502, {
      message: 'Couldn’t write down what you said. Try again.',
    });
  }
}

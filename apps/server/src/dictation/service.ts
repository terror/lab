import { schema } from '@lab/db';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { apiKey } from '../core/credentials';
import { db } from '../core/db';
import { report } from '../core/report';
import { charge } from '../usage/helpers';
import { checkSpend } from '../usage/spend';
import { ownSpeech, transcribeHere } from './own-speech';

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

export async function dictationStatus(workspaceId: number) {
  const own = (await ownSpeech(workspaceId)) !== undefined;

  return {
    available: own || (await apiKey(workspaceId, PROVIDER)) !== undefined,
    own,
  };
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

async function recordDictation(
  workspaceId: number,
  ownerId: string,
  seconds: number
) {
  await db.insert(schema.usageEvent).values({
    ...charge({
      cost: Math.ceil(seconds) * DOLLARS_PER_SECOND,
      kind: 'dictation',
      model: MODEL,
      provider: PROVIDER,
    }),
    ownerId,
    workspaceId,
  });
}

async function transcribeHosted(
  workspaceId: number,
  ownerId: string,
  audio: File,
  mediaType: string
) {
  const key = await apiKey(workspaceId, PROVIDER);

  if (key === undefined) {
    throw new HTTPException(409, {
      message:
        'Dictation needs a speech server or a Vercel AI Gateway key. The admin can add one in Settings → Providers.',
    });
  }

  await checkSpend(ownerId);

  const { durationInSeconds, text } = await request(key, audio, mediaType);

  await recordDictation(
    workspaceId,
    ownerId,
    durationInSeconds ?? audio.size / BYTES_PER_SECOND
  ).catch(report);

  return text;
}

export async function transcribe(
  workspaceId: number,
  ownerId: string,
  audio: File,
  mediaType: string
) {
  const speech = await ownSpeech(workspaceId);

  try {
    const text = speech
      ? await transcribeHere(speech, audio, mediaType)
      : await transcribeHosted(workspaceId, ownerId, audio, mediaType);

    return text.trim();
  } catch (error) {
    if (error instanceof HTTPException) {
      throw error;
    }

    report(error);

    throw new HTTPException(502, {
      message: 'Couldn’t write down what you said. Try again.',
    });
  }
}

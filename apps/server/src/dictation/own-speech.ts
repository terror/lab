import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { credentials } from '../core/credentials';
import { type Field, addressField, keyField } from '../core/fields';
import { NO_KEY, serverAddress, serverFetch } from '../core/own-servers';
import { SPEECH } from '../core/server-only';
import silence from './silence.webm' with { type: 'file' };

const EXAMPLE = 'http://localhost:5092';

const USUAL_MODEL = 'whisper-1';

const CHECK_TIMEOUT = 60_000;

const TIMEOUT = 240_000;

const answerSchema = z.object({ text: z.string() });

type Speech = { address: string; key: string; model?: string };

async function send(
  { address, key, model = USUAL_MODEL }: Speech,
  audio: Blob,
  mediaType: string,
  timeout: number
) {
  const form = new FormData();

  form.set(
    'file',
    new File([audio], `dictation.${mediaType.replace('audio/', '')}`, {
      type: mediaType,
    })
  );

  form.set('model', model);
  form.set('response_format', 'json');

  return serverFetch(`${address}/v1/audio/transcriptions`, {
    body: form,
    headers: key === NO_KEY ? {} : { authorization: `Bearer ${key}` },
    method: 'POST',
    signal: AbortSignal.timeout(timeout),
  });
}

async function check(
  value: string,
  key: string,
  { model }: Record<string, string>
) {
  const address = serverAddress(value, EXAMPLE).replace(/\/+v1$/, '');

  const response = await send(
    { address, key, model },
    Bun.file(new URL(silence, import.meta.url)),
    'audio/webm',
    CHECK_TIMEOUT
  ).catch(() => {
    throw new HTTPException(400, {
      message: `Couldn’t reach a speech server at ${address}`,
    });
  });

  if ([401, 403].includes(response.status)) {
    throw new HTTPException(400, {
      message: 'This server needs a valid API key',
    });
  }

  const answer: unknown = await response.json().catch(() => undefined);

  if (!response.ok || !answerSchema.safeParse(answer).success) {
    throw new HTTPException(400, {
      message: `The server at ${address} can’t write down recordings from a browser. Check its model, and that it accepts WebM.`,
    });
  }

  return address;
}

export const speechProviders = [
  {
    check,
    fields: [
      addressField(EXAMPLE),
      { id: 'model', label: 'Model', optional: true, secret: false },
      { ...keyField, optional: true },
    ] satisfies Field[],
    id: SPEECH,
    name: 'Speech server',
  },
];

export async function ownSpeech(
  workspaceId: number
): Promise<Speech | undefined> {
  const credential = await credentials(workspaceId).read(SPEECH);

  if (credential?.type !== 'api_key' || !credential.env?.address) {
    return undefined;
  }

  const { address, model } = credential.env;

  return { address, key: credential.key ?? NO_KEY, model };
}

export async function transcribeHere(
  speech: Speech,
  audio: File,
  mediaType: string
) {
  const response = await send(speech, audio, mediaType, TIMEOUT);

  if (!response.ok) {
    throw new Error(
      `The speech server failed (${response.status}): ${await response.text()}`
    );
  }

  return answerSchema.parse(await response.json()).text;
}

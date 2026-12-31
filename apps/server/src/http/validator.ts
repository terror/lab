import {
  ARTIFACT_ID_CHARACTERS,
  ARTIFACT_ID_LENGTH,
} from '@lab/protocol/details';
import { SEARCH_LENGTH } from '@lab/protocol/lengths';
import type { ValidationTargets } from 'hono';
import { validator as describedValidator } from 'hono-openapi';
import { bodyLimit } from 'hono/body-limit';
import { every } from 'hono/combine';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

export const BODY_BYTES = 1_000_000;

export function megabytes(bytes: number) {
  return `${bytes / 1_000_000} MB`;
}

export function limitBody(maxSize: number) {
  return bodyLimit({
    maxSize,
    onError: () => {
      throw new HTTPException(413, { message: 'Request body is too large' });
    },
  });
}

export function validator<
  Target extends keyof ValidationTargets,
  Schema extends z.ZodType,
>(target: Target, schema: Schema, maxSize = BODY_BYTES) {
  const validate = describedValidator(target, schema, (result) => {
    if (!result.success) {
      throw new HTTPException(400, {
        message: result.error.map(({ message }) => message).join('\n'),
      });
    }
  });

  if (target !== 'form' && target !== 'json') {
    return validate;
  }

  return Object.assign(every(limitBody(maxSize), validate), validate);
}

export const plainText = z
  .string()
  .refine((value) => !value.includes('\0'), 'Text can’t have null characters');

export const searchText = z
  .string()
  .trim()
  .min(1)
  .transform((text) => text.slice(0, SEARCH_LENGTH));

export const positiveId = z.coerce.number().int().positive();

export const idParam = validator('param', z.object({ id: positiveId }));

export const keyParam = validator('param', z.object({ id: z.string().min(1) }));

export const appId = z
  .string()
  .regex(new RegExp(`^${ARTIFACT_ID_CHARACTERS}{1,${ARTIFACT_ID_LENGTH}}$`));

export const appFields = z.object({
  artifactId: appId.describe('Name of the app, from `lab apps`'),
  id: positiveId.describe('Number of the chat it is in, from `lab apps`'),
});

export const appParams = validator('param', appFields);

export const uuidParam = validator('param', z.object({ id: z.uuid() }));

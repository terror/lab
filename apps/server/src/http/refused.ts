import { failure } from '@lab/harness';
import { HTTPException } from 'hono/http-exception';

export function refused(error: unknown) {
  if (error instanceof HTTPException) {
    return failure(error.message);
  }

  throw error;
}

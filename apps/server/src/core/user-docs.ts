import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Draft } from '@earendil-works/chord/delta';
import type {
  JsonObject,
  SessionDocFamilyToken,
} from '@earendil-works/pi-durable';

import { harness } from './harness';

export function readUserDoc<T extends JsonObject>(
  doc: SessionDocFamilyToken<T, null>,
  ownerId: string
) {
  return harness().snapshot(doc, ownerId, BACKGROUND_CONTEXT);
}

export function changeUserDoc<T extends JsonObject, R>(
  doc: SessionDocFamilyToken<T, null>,
  ownerId: string,
  change: (doc: Draft<T>) => R
): Promise<R> {
  return harness().commit(
    async (tx) => change(await tx.doc(doc, ownerId, null)),
    BACKGROUND_CONTEXT
  );
}

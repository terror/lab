import type { Models } from '@earendil-works/pi-ai';
import type { CompactionSettings } from '@earendil-works/pi-durable';

const ROOMY = 128_000;

const TIGHT = 64_000;

export function smallModels(
  models: Models
): NonNullable<CompactionSettings['modelOverrides']> {
  return Object.fromEntries(
    models
      .getModels()
      .filter(({ contextWindow }) => contextWindow < ROOMY)
      .map(({ contextWindow, id, provider }) => {
        const eighth = Math.floor(contextWindow / 8);

        return [
          `${provider}/${id}`,
          {
            backgroundTokens: contextWindow < TIGHT ? 0 : eighth,
            keepRecentTokens: eighth,
            reserveTokens: Math.min(eighth * 2, 16_384),
          },
        ];
      })
  );
}

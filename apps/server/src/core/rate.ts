const MINUTE = 60_000;

const buckets = {
  agentMessages: 10,
  agents: 120,
  asks: 10,
  computer: 30,
  connectors: 10,
  dictation: 10,
  documents: 60,
  live: 60,
  messages: 30,
  passwords: 10,
  uploads: 30,
};

export const hits = new Map<string, number[]>();

export type Bucket = keyof typeof buckets;

function forget(before: number) {
  for (const [key, times] of hits) {
    if (times.some((at) => at > before)) {
      return;
    }

    hits.delete(key);
  }
}

export function take(bucket: Bucket, id: string) {
  const key = `${bucket}:${id}`;

  const now = Date.now();

  forget(now - MINUTE);

  const recent = (hits.get(key) ?? []).filter((at) => at > now - MINUTE);

  const [oldest] = recent;

  if (oldest !== undefined && recent.length >= buckets[bucket]) {
    return Math.max(1, Math.ceil((oldest + MINUTE - now) / 1000));
  }

  hits.delete(key);
  hits.set(key, [...recent, now]);

  return undefined;
}

export function tooOften(seconds: number) {
  return `You’re doing that too often. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`;
}

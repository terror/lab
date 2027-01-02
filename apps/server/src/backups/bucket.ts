import { S3Client } from 'bun';

import { env } from '../env';

const SETTINGS = [
  'LAB_BACKUP_PATH',
  'LAB_BACKUP_S3_ACCESS_KEY_ID',
  'LAB_BACKUP_S3_BUCKET',
  'LAB_BACKUP_S3_SECRET_ACCESS_KEY',
] as const;

export type Bucket = ReturnType<typeof openBucket>;

export function openBucket(options: ConstructorParameters<typeof S3Client>[0]) {
  const client = new S3Client(options);

  return {
    keys: async () => {
      const keys: string[] = [];

      let continuationToken: string | undefined;

      do {
        const page = await client.list({ continuationToken });

        keys.push(...(page.contents ?? []).map(({ key }) => key));

        continuationToken = page.isTruncated
          ? page.nextContinuationToken
          : undefined;
      } while (continuationToken);

      return keys;
    },
    put: async (key: string, path: string) => {
      await client.write(key, Bun.file(path));
    },
    remove: (key: string) => client.delete(key),
  };
}

export function backupBucket() {
  const missing = SETTINGS.filter((name) => !env[name]);

  if (missing.length > 0) {
    if (env.LAB_BACKUP_S3_BUCKET) {
      console.warn(
        `LAB_BACKUP_S3_BUCKET is set without ${missing.join(' and ')}, so backups aren’t copied to it.`
      );
    }

    return undefined;
  }

  return openBucket({
    accessKeyId: env.LAB_BACKUP_S3_ACCESS_KEY_ID,
    bucket: env.LAB_BACKUP_S3_BUCKET,
    endpoint: env.LAB_BACKUP_S3_ENDPOINT,
    region: env.LAB_BACKUP_S3_REGION,
    secretAccessKey: env.LAB_BACKUP_S3_SECRET_ACCESS_KEY,
  });
}

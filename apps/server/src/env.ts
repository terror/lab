import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const schema = z.object({
  BETTER_AUTH_SECRET: z.string().min(32),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  GITHUB_CLIENT_ID: z.string().min(1).optional(),
  GITHUB_CLIENT_SECRET: z.string().min(1).optional(),
  GMAIL_CLIENT_ID: z.string().min(1).optional(),
  GMAIL_CLIENT_SECRET: z.string().min(1).optional(),
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  LAB_ADDRESS_HEADER: z.string().min(1).default('x-real-ip'),
  LAB_ADMIN_EMAIL: z.email(),
  LAB_ALLOWED_EMAILS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((pattern) => pattern.trim().toLowerCase())
        .filter(Boolean)
    ),
  LAB_BACKUP_PATH: z.string().min(1).optional(),
  LAB_BACKUP_S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  LAB_BACKUP_S3_BUCKET: z.string().min(1).optional(),
  LAB_BACKUP_S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
  LAB_BACKUP_S3_REGION: z.string().min(1).optional(),
  LAB_BACKUP_S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  LAB_CREDENTIALS_KEY: z.string().min(32).optional(),
  LAB_CREDENTIALS_KEY_PREVIOUS: z.string().min(32).optional(),
  LAB_COMPUTER_PATH: z.string().min(1).default('/run/computer'),
  LAB_COMPUTER_USERS: z.enum(['admin', 'everyone']).default('admin'),
  LAB_DEFAULT_MODEL: z.string().min(1).default('anthropic/claude-sonnet-5.5'),
  LAB_HOST: z.string().min(1).default('127.0.0.1'),
  LAB_IMAGE_MODEL: z.string().min(1).default('google/gemini-nano-banana-3'),
  LAB_LOCALHOST: z.string().min(1).optional(),
  LAB_MONTHLY_LIMIT: z.coerce.number().positive().optional(),
  LAB_ORIGIN: z.url(),
  LAB_SANDBOX_PROVIDER: z.enum(['local', 'vercel']).optional(),
  LAB_STORAGE_LIMIT: z.coerce.number().positive().optional(),
  LAB_STORAGE_PATH: z
    .string()
    .min(1)
    .default(fileURLToPath(new URL('../../../lab.sqlite', import.meta.url))),
  NODE_ENV: z.string().min(1).default('production'),
  RAILWAY_GIT_COMMIT_SHA: z.string().min(1).default('development'),
  SENTRY_DSN: z.url().optional(),
  SENTRY_WEB_DSN: z.url().optional(),
  VERCEL_PROJECT_ID: z.string().min(1).optional(),
  VERCEL_TEAM_ID: z.string().min(1).optional(),
  VERCEL_TOKEN: z.string().min(1).optional(),
});

const result = schema.safeParse(process.env);

if (!result.success) {
  throw new Error(
    `Invalid environment variables:\n${z.prettifyError(result.error)}`
  );
}

export const env = result.data;

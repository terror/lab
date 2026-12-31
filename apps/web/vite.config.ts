import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress } from 'node:zlib';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const brotli = promisify(brotliCompress);

function compress(): Plugin {
  return {
    apply: 'build',
    name: 'compress',
    async writeBundle({ dir }) {
      if (!dir) {
        return;
      }

      const files = await readdir(dir, { recursive: true });

      await Promise.all(
        files
          .filter((file) => /\.(css|html|m?js|json|svg|wasm)$/.test(file))
          .map(async (file) => {
            const path = join(dir, file);

            await writeFile(`${path}.br`, await brotli(await readFile(path)));
          })
      );
    },
  };
}

async function uploadSourceMaps(env: Record<string, string>) {
  const {
    SENTRY_AUTH_TOKEN: authToken,
    SENTRY_ORG: org,
    SENTRY_PROJECT: project,
  } = env;

  if (!authToken || !org || !project) {
    return [];
  }

  process.env.SENTRY_CLI_NO_TELEMETRY = '1';

  const { sentryVitePlugin } = await import('@sentry/bundler-plugins/vite');

  return sentryVitePlugin({
    authToken,
    org,
    project,
    release: {
      create: false,
      finalize: false,
      inject: false,
      name: env.RAILWAY_GIT_COMMIT_SHA,
      setCommits: false,
    },
    sourcemaps: { delete: true },
    telemetry: false,
  });
}

export default defineConfig(({ mode }) => {
  const envDir = fileURLToPath(new URL('../..', import.meta.url));
  const env = loadEnv(mode, envDir, '');

  const hostname = env.LAB_HOST ?? '127.0.0.1';
  const port = env.BUN_PORT ?? env.PORT ?? env.NODE_PORT ?? '3000';

  return {
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'vendor', tags: ['$initial'], test: /node_modules/ },
              {
                name: 'app',
                tags: ['$initial'],
                test: /\/(apps\/web\/src|packages)\//,
              },
            ],
          },
        },
      },
    },
    envDir,
    plugins: [react(), tailwindcss(), compress(), uploadSourceMaps(env)],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': `http://${hostname}:${port}`,
        '/frame': `http://${hostname}:${port}`,
      },
    },
    worker: {
      format: 'es',
      plugins: () => [uploadSourceMaps(env)],
    },
  };
});

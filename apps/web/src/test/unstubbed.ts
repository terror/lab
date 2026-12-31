import type { Plugin } from 'vite';

export function failUnstubbed(): Plugin {
  return {
    configureServer({ config, middlewares }) {
      for (const path of ['/api', '/frame']) {
        middlewares.use(path, ({ method, originalUrl }, response) => {
          const error = `Nothing stubs ${method} ${originalUrl}`;

          config.logger.error(error);

          response.writeHead(500, { 'content-type': 'application/json' });
          response.end(JSON.stringify({ error }));
        });
      }
    },
    name: 'fail-unstubbed',
  };
}

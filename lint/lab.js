import { existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const layers = {
  '/apps/server/src/': [
    'env',
    'core',
    'backups',
    'docs',
    'places',
    'account',
    'http',
    'preferences',
    'transcript',
    'skills',
    'models',
    'usage',
    'files',
    'app-data',
    'library',
    'history',
    'sandbox',
    'web',
    'dictation',
    'projects',
    'memory',
    'images',
    'connectors',
    'capabilities',
    'workspace',
    'chats',
    'artifacts',
    'documents',
    'trash',
    'schedules',
    'push',
    'pipelines',
    'services',
    'extensions',
    'search',
    'people',
    'providers',
    'mcp',
  ],
  '/apps/web/src/': [
    ['assets', 'components/ui', 'lib', 'scenes'],
    'components/shared',
    'components/markdown',
    'components/docs',
    'components/changelog',
    'components/asks',
    'components/files',
    'components/documents',
    'components/maps',
    'components/composer',
    'components/artifacts',
    'components/tools',
    'components/library',
    'components/chats',
    'components/settings',
    'components/projects',
    'components/scheduled',
    'components/chat',
    'components/search',
    'components/sidebar',
    'components/landing',
    'components/shell',
    'components/home',
  ],
};

function layerOf(path) {
  return path.split('/', path.startsWith('components/') ? 2 : 1).join('/');
}

const pairedTests = {
  create(context) {
    const tested = context.filename.replace(/\.test\.tsx?$/, '');

    const paired = ['.ts', '.tsx', '.css', '.js'].some((extension) =>
      existsSync(tested + extension)
    );

    if (paired) {
      return {};
    }

    return {
      Program() {
        context.report({
          loc: { column: 0, line: 1 },
          message:
            'Name this test after the file it tests, and keep the two side by side.',
        });
      },
    };
  },
};

const orderedLayers = {
  create(context) {
    const app = Object.keys(layers).find((directory) =>
      context.filename.includes(directory)
    );

    if (app === undefined) {
      return {};
    }

    const [root, path] = context.filename.split(app);

    if (!path.includes('/')) {
      return {};
    }

    const layer = layerOf(path);

    const index = layers[app].findIndex((tier) =>
      [tier].flat().includes(layer)
    );

    if (index === -1) {
      return {
        Program() {
          context.report({
            loc: { column: 0, line: 1 },
            message: `Add ${layer} to the list in lint/lab.js, after every directory it imports.`,
          });
        },
      };
    }

    const allowed = layers[app].slice(0, index + 1).flat();

    const targetOf = (specifier) => {
      if (specifier?.startsWith('@/')) {
        return specifier.slice(2);
      }

      return specifier?.startsWith('.')
        ? relative(root + app, join(dirname(context.filename), specifier))
        : undefined;
    };

    const check = ({ source }) => {
      const target = targetOf(source?.value);

      if (target !== undefined && !allowed.includes(layerOf(target))) {
        context.report({
          message: `${layer} can’t import ${target}. A directory may import only the ones before it in lint/lab.js. Move what you need into one of those, or move this code to a directory after ${layerOf(target)}.`,
          node: source,
        });
      }
    };

    return {
      ExportAllDeclaration: check,
      ExportNamedDeclaration: check,
      ImportDeclaration: check,
      ImportExpression: check,
    };
  },
};

const routesWithoutQueries = {
  create(context) {
    const check = ({ source }) => {
      if (source?.value?.endsWith('/core/db')) {
        context.report({
          message:
            'Routes don’t query the database. Move the query into this feature’s service.ts and call it from here.',
          node: source,
        });
      }
    };

    return {
      ExportAllDeclaration: check,
      ExportNamedDeclaration: check,
      ImportDeclaration: check,
      ImportExpression: check,
    };
  },
};

export default {
  meta: { name: 'lab' },
  rules: {
    layers: orderedLayers,
    'paired-tests': pairedTests,
    'routes-without-queries': routesWithoutQueries,
  },
};

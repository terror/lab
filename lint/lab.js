import { existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const layers = ['env', 'core', 'account', 'http', 'transcript', 'models'];

const server = '/apps/server/src/';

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
    const [root, path = ''] = context.filename.split(server);

    const [layer] = path.split('/');

    const allowed = layers.slice(0, layers.indexOf(layer) + 1);

    if (allowed.length === 0) {
      return {};
    }

    const check = ({ source }) => {
      if (!source?.value?.startsWith('.')) {
        return;
      }

      const target = relative(
        root + server,
        join(dirname(context.filename), source.value)
      );

      if (!allowed.includes(target.split('/')[0])) {
        context.report({
          message: `${layer} may import only ${allowed.join(', ')}. Move what you need from ${target} into one of those, or move this code to a directory that may import it.`,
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
  rules: { layers: orderedLayers, 'paired-tests': pairedTests },
};

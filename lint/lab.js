import { existsSync } from 'node:fs';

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

export default {
  meta: { name: 'lab' },
  rules: { 'paired-tests': pairedTests },
};

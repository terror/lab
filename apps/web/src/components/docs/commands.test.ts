import { expect, test } from 'vitest';

import { matching } from './commands';

test('commands are found by what they do and the group they are in', () => {
  const head = '| a | b |\n| - | - |';

  const source = `
## Foo

bar

${head}
| one | Do this |
| two | Do that |

## Baz

${head}
| three | Do this |
`;

  expect([
    matching(source, 'THIS do'),
    matching(source, 'foo that'),
    matching(source, 'qux'),
  ]).toEqual([
    [
      { name: 'Foo', source: `${head}\n| one | Do this |` },
      { name: 'Baz', source: `${head}\n| three | Do this |` },
    ],
    [{ name: 'Foo', source: `${head}\n| two | Do that |` }],
    [],
  ]);
});

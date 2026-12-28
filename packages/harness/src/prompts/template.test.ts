import { expect, test } from 'bun:test';

import { template } from './template';

test('a template takes each value as it is', () => {
  const render = template<{ foo: string[] }>(
    '{% for bar in foo %}\n- {{ bar }}\n{% endfor %}\n'
  );

  expect(render({ foo: ['{{ foo }}', '<baz>'] })).toBe('- {{ foo }}\n- <baz>');
});

test('a name nothing fills is an error', () => {
  const render = template<{ foo: object }>('{% if foo.bar %}baz{% endif %}');

  expect(() => render({ foo: {} })).toThrow(
    new Error(
      'Nothing fills {"type":"MemberExpression","object":{"type":"Identifier","value":"foo"},"property":{"type":"Identifier","value":"bar"},"computed":false}'
    )
  );
});

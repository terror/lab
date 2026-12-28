import { expect, test } from 'bun:test';

import { callScript, fillTemplate, scriptElement } from './template';

test('a template takes each value as it is', () => {
  expect(fillTemplate('{{foo}} {{bar}}', { bar: '$&', foo: '{{bar}}' })).toBe(
    '{{bar}} $&'
  );

  expect(() => fillTemplate('{{foo}}', {})).toThrow(
    new Error('Nothing fills {{foo}}')
  );
});

test('a script’s values and code can’t end its element', () => {
  const script = callScript(['foo'], 'bar', { baz: '</script><!--' });

  expect([script, scriptElement("'</script>'")]).toEqual([
    '(() => {\nfoo\nbar({"baz":"\\u003c/script>\\u003c!--"});\n})();',
    "<script>'<\\/script>'</script>",
  ]);
});

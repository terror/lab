import { expect, test } from 'bun:test';
import nodes from 'lucide-static/icon-nodes.json';

import { appIcons, renamedAppIcons } from './icons';

test('every icon an app can ask for exists', () => {
  const names = [...appIcons, ...Object.values(renamedAppIcons)];

  expect(names.filter((name) => !Object.hasOwn(nodes, name))).toEqual([]);
});

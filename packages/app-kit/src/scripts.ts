import nodes from 'lucide-static/icon-nodes.json';

import theme from './frame/chart-theme.js' with { type: 'text' };
import icons from './frame/icons.js' with { type: 'text' };
import { appIcons, renamedAppIcons } from './icons';
import { callScript } from './template';

const shapes: Record<string, unknown> = nodes;

const drawn = Object.fromEntries<unknown>([
  ...appIcons.map((name) => [name, shapes[name]] as const),
  ...Object.entries(renamedAppIcons).map(
    ([before, name]) => [before, shapes[name]] as const
  ),
]);

export const chartTheme = callScript([theme], 'startChartTheme');

export const iconScript = callScript([icons], 'startIcons', drawn);

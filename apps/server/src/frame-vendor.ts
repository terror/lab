import { appIcons, renamedAppIcons } from '@lab/harness';
import nodes from 'lucide-static/icon-nodes.json';

const icons: Record<string, unknown> = nodes;

const drawn = Object.fromEntries([
  ...appIcons.map((name) => [name, icons[name]]),
  ...Object.entries(renamedAppIcons).map(([before, name]) => [
    before,
    icons[name],
  ]),
]);

export const iconScript = `(() => {
  const icons = ${JSON.stringify(drawn)};
  const space = 'http://www.w3.org/2000/svg';
  const frame = { fill: 'none', height: '100%', stroke: 'currentColor', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-width': 2, viewBox: '0 0 24 24', width: '100%' };
  const shape = (tag, attributes) => {
    const node = document.createElementNS(space, tag);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
    return node;
  };
  const draw = (target) => {
    const svg = shape('svg', frame);
    svg.append(...(icons[target.getAttribute('data-lucide')] || []).map(([tag, attributes]) => shape(tag, attributes)));
    target.setAttribute('aria-hidden', 'true');
    target.replaceChildren(svg);
  };
  const drawAll = (root) => root.querySelectorAll('[data-lucide]').forEach(draw);
  new MutationObserver((changes) => changes.forEach(({ addedNodes, target, type }) => {
    if (type === 'attributes') {
      draw(target);
    }
    addedNodes.forEach((node) => {
      if (node.nodeType === 1 && node.namespaceURI !== space) {
        if (node.matches('[data-lucide]')) {
          draw(node);
        }
        drawAll(node);
      }
    });
  })).observe(document, { attributeFilter: ['data-lucide'], childList: true, subtree: true });
  window.lucide = { createIcons: () => drawAll(document) };
})();`;

export const chartTheme = `(() => {
  const read = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const resolve = (value) => typeof value === 'string' ? value.replace(/var\\((--[\\w-]+)\\)/g, (_, name) => read(name)) : value;
  const palette = () => [1, 2, 3, 4, 5, 6].map((number) => read('--chart-' + number));
  const theme = () => {
    const { defaults } = Chart;
    defaults.color = read('--muted-foreground');
    defaults.borderColor = read('--border');
    defaults.font.family = getComputedStyle(document.body || document.documentElement).fontFamily;
    defaults.font.size = 12;
    defaults.plugins.colors.enabled = false;
    defaults.scales.category.grid = { display: false };
    Object.assign(defaults.plugins.legend, { align: 'start', position: 'bottom' });
    Object.assign(defaults.plugins.legend.labels, { boxHeight: 8, boxWidth: 8, padding: 16, usePointStyle: true });
    Object.assign(defaults.plugins.tooltip, { backgroundColor: read('--foreground'), bodyColor: read('--background'), boxPadding: 4, cornerRadius: 8, padding: 8, titleColor: read('--background'), usePointStyle: true });
    Object.assign(defaults.elements.arc, { borderColor: read('--background'), borderWidth: 2 });
    Object.assign(defaults.elements.bar, { borderRadius: 4 });
    Object.assign(defaults.elements.line, { borderWidth: 2, tension: 0.3 });
    Object.assign(defaults.elements.point, { hoverRadius: 5, radius: 0 });
  };
  const given = new WeakMap();
  const keys = ['backgroundColor', 'borderColor', 'pointBackgroundColor'];
  const paint = (chart) => chart.data.datasets.forEach((dataset, index) => {
    if (!given.has(dataset)) {
      given.set(dataset, Object.fromEntries(keys.map((key) => [key, dataset[key]])));
    }
    const colors = palette();
    const original = given.get(dataset);
    const slices = ['doughnut', 'pie', 'polarArea'].includes(dataset.type || chart.config.type);
    if (keys.every((key) => original[key] === undefined)) {
      const color = slices ? dataset.data.map((_, slice) => colors[slice % colors.length]) : colors[index % colors.length];
      dataset.backgroundColor = color;
      if (!slices) {
        dataset.borderColor = color;
      }
      return;
    }
    keys.filter((key) => original[key] !== undefined).forEach((key) => {
      dataset[key] = Array.isArray(original[key]) ? original[key].map(resolve) : resolve(original[key]);
    });
  });
  theme();
  Chart.register({ beforeUpdate: paint, id: 'lab' });
  addEventListener('DOMContentLoaded', theme);
  addEventListener('themechange', () => {
    theme();
    Object.values(Chart.instances).forEach((chart) => chart.update('none'));
  });
})();`;

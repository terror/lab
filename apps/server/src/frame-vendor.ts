import nodes from 'lucide-static/icon-nodes.json';

const names = [
  'activity',
  'airplay',
  'alarm-clock',
  'anchor',
  'apple',
  'archive',
  'arrow-down',
  'arrow-down-up',
  'arrow-left',
  'arrow-left-right',
  'arrow-right',
  'arrow-up',
  'arrow-up-down',
  'arrow-up-right',
  'at-sign',
  'award',
  'baby',
  'badge-check',
  'ban',
  'banknote',
  'battery',
  'bed',
  'bell',
  'bookmark',
  'book',
  'book-open',
  'box',
  'brain',
  'briefcase',
  'brush',
  'bug',
  'building',
  'bus',
  'cake',
  'calculator',
  'calendar',
  'calendar-check',
  'calendar-days',
  'camera',
  'car',
  'carrot',
  'chart-column',
  'chart-line',
  'chart-pie',
  'check',
  'check-check',
  'chevron-down',
  'chevron-left',
  'chevron-right',
  'chevron-up',
  'chevrons-up-down',
  'circle',
  'circle-check',
  'circle-dot',
  'circle-pause',
  'circle-play',
  'circle-plus',
  'circle-x',
  'clipboard',
  'clipboard-list',
  'clock',
  'cloud',
  'cloud-rain',
  'cloud-sun',
  'code',
  'coffee',
  'coins',
  'compass',
  'copy',
  'cpu',
  'credit-card',
  'crosshair',
  'crown',
  'cup-soda',
  'database',
  'delete',
  'dice-5',
  'dollar-sign',
  'download',
  'droplet',
  'droplets',
  'dumbbell',
  'earth',
  'egg',
  'ellipsis',
  'equal',
  'eraser',
  'euro',
  'external-link',
  'eye',
  'eye-off',
  'feather',
  'file',
  'file-text',
  'film',
  'flag',
  'flame',
  'flask-conical',
  'flower',
  'folder',
  'footprints',
  'fuel',
  'gamepad-2',
  'gauge',
  'gem',
  'gift',
  'glass-water',
  'globe',
  'graduation-cap',
  'grid-3x3',
  'grip-vertical',
  'hammer',
  'hand',
  'handshake',
  'hash',
  'headphones',
  'heart',
  'heart-pulse',
  'hourglass',
  'house',
  'image',
  'inbox',
  'infinity',
  'info',
  'key',
  'keyboard',
  'lamp',
  'landmark',
  'languages',
  'laptop',
  'layers',
  'layout-grid',
  'leaf',
  'library',
  'lightbulb',
  'link',
  'list',
  'list-checks',
  'list-todo',
  'loader-circle',
  'lock',
  'log-out',
  'mail',
  'map',
  'map-pin',
  'maximize',
  'medal',
  'megaphone',
  'menu',
  'message-circle',
  'message-square',
  'mic',
  'milk',
  'minimize',
  'minus',
  'moon',
  'mountain',
  'mouse-pointer',
  'navigation',
  'newspaper',
  'notebook-pen',
  'package',
  'palette',
  'paperclip',
  'party-popper',
  'pause',
  'pencil',
  'percent',
  'phone',
  'piggy-bank',
  'pill',
  'pin',
  'pizza',
  'plane',
  'play',
  'plug',
  'plus',
  'pound-sterling',
  'printer',
  'puzzle',
  'receipt',
  'recycle',
  'redo',
  'redo-2',
  'refresh-cw',
  'repeat',
  'rocket',
  'rotate-ccw',
  'rotate-cw',
  'route',
  'ruler',
  'salad',
  'save',
  'scale',
  'scissors',
  'search',
  'send',
  'settings',
  'share',
  'share-2',
  'shield',
  'shirt',
  'shopping-bag',
  'shopping-basket',
  'shopping-cart',
  'shuffle',
  'skip-back',
  'skip-forward',
  'sliders-horizontal',
  'smartphone',
  'snowflake',
  'sofa',
  'soup',
  'sparkles',
  'sprout',
  'square',
  'square-check',
  'star',
  'stethoscope',
  'sticky-note',
  'store',
  'sun',
  'sunrise',
  'sunset',
  'swords',
  'table',
  'tag',
  'target',
  'tent',
  'thermometer',
  'thumbs-down',
  'thumbs-up',
  'ticket',
  'timer',
  'trash',
  'tree-pine',
  'trending-down',
  'trending-up',
  'trophy',
  'truck',
  'tv',
  'umbrella',
  'undo',
  'undo-2',
  'upload',
  'user',
  'user-plus',
  'users',
  'utensils',
  'volume-2',
  'volume-x',
  'wallet',
  'watch',
  'wheat',
  'wifi',
  'wind',
  'wine',
  'wrench',
  'x',
  'zap',
  'zoom-in',
  'zoom-out',
];

const renamed = {
  'alert-circle': 'circle-exclamation-point',
  'alert-triangle': 'triangle-exclamation-point',
  'align-left': 'text-align-start',
  'bar-chart': 'chart-column',
  'bar-chart-3': 'chart-column',
  'check-circle': 'circle-check',
  'circle-alert': 'circle-exclamation-point',
  'circle-help': 'circle-question-mark',
  edit: 'square-pen',
  filter: 'funnel',
  frown: 'face-slightly-frowning',
  'help-circle': 'circle-question-mark',
  home: 'house',
  'more-horizontal': 'ellipsis',
  music: 'eighth-notes',
  'pencil-line': 'pencil',
  smile: 'face-slightly-smiling',
  'stop-circle': 'circle-stop',
  'trash-2': 'trash',
  'triangle-alert': 'triangle-exclamation-point',
  waves: 'waves-horizontal',
  'x-circle': 'circle-x',
};

const icons: Record<string, unknown> = nodes;

const drawn = Object.fromEntries([
  ...names.map((name) => [name, icons[name]]),
  ...Object.entries(renamed).map(([before, name]) => [before, icons[name]]),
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

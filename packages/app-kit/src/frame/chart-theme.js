function read(name) {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
}

function resolve(value) {
  return typeof value === 'string'
    ? value.replace(/var\((--[\w-]+)\)/g, (_, name) => read(name))
    : value;
}

function palette() {
  return [1, 2, 3, 4, 5, 6].map((number) => read('--chart-' + number));
}

function theme() {
  const { defaults } = Chart;

  defaults.color = read('--muted-foreground');
  defaults.borderColor = read('--border');
  defaults.font.family = getComputedStyle(
    document.body || document.documentElement
  ).fontFamily;
  defaults.font.size = 12;
  defaults.plugins.colors.enabled = false;
  defaults.scales.category.grid = { display: false };

  Object.assign(defaults.plugins.legend, {
    align: 'start',
    position: 'bottom',
  });

  Object.assign(defaults.plugins.legend.labels, {
    boxHeight: 8,
    boxWidth: 8,
    padding: 16,
    usePointStyle: true,
  });

  Object.assign(defaults.plugins.tooltip, {
    backgroundColor: read('--foreground'),
    bodyColor: read('--background'),
    boxPadding: 4,
    cornerRadius: 8,
    padding: 8,
    titleColor: read('--background'),
    usePointStyle: true,
  });

  Object.assign(defaults.elements.arc, {
    borderColor: read('--background'),
    borderWidth: 2,
  });

  Object.assign(defaults.elements.bar, { borderRadius: 4 });
  Object.assign(defaults.elements.line, { borderWidth: 2, tension: 0.3 });
  Object.assign(defaults.elements.point, { hoverRadius: 5, radius: 0 });
}

function startChartTheme() {
  const given = new WeakMap();

  const keys = ['backgroundColor', 'borderColor', 'pointBackgroundColor'];

  const paint = (chart) =>
    chart.data.datasets.forEach((dataset, index) => {
      if (!given.has(dataset)) {
        given.set(
          dataset,
          Object.fromEntries(keys.map((key) => [key, dataset[key]]))
        );
      }

      const colors = palette();
      const original = given.get(dataset);

      const slices = ['doughnut', 'pie', 'polarArea'].includes(
        dataset.type || chart.config.type
      );

      if (keys.every((key) => original[key] === undefined)) {
        const color = slices
          ? dataset.data.map((_, slice) => colors[slice % colors.length])
          : colors[index % colors.length];

        dataset.backgroundColor = color;

        if (!slices) {
          dataset.borderColor = color;
        }

        return;
      }

      keys
        .filter((key) => original[key] !== undefined)
        .forEach((key) => {
          dataset[key] = Array.isArray(original[key])
            ? original[key].map(resolve)
            : resolve(original[key]);
        });
    });

  theme();

  Chart.register({ beforeUpdate: paint, id: 'lab' });

  addEventListener('DOMContentLoaded', theme);
  addEventListener('themechange', () => {
    theme();
    Object.values(Chart.instances).forEach((chart) => chart.update('none'));
  });
}

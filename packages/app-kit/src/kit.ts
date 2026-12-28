export const APP_KIT = 1;

export const appColors = [1, 2, 3, 4, 5, 6].map(
  (number) => `--chart-${number}`
);

export const appVariables = [
  '--background',
  '--foreground',
  '--card',
  '--muted-foreground',
  '--border',
  '--hover',
  '--tint',
  '--tint-foreground',
  '--destructive',
  '--radius',
  ...appColors,
];

const appClasses = {
  app: 'the page: one centered column of sections. Put everything in it.',
  card: 'a bordered group. Never put one inside another.',
  chart: 'the box a chart canvas goes in.',
  danger: 'a button that deletes.',
  empty: 'nothing here yet: a strong title and one line.',
  field: 'a label element around its text and its control.',
  grid: 'equal columns that wrap.',
  grow: 'takes the space left in a row or list item.',
  icon: 'a square button with only an icon. Give it an aria-label.',
  list: 'a ul whose items are lines with a divider.',
  muted: 'secondary text.',
  primary: 'the one main button on screen.',
  quiet: 'a button without a border.',
  row: 'things side by side that wrap.',
  badge: 'a small label.',
  stack: 'things in a column, closer than sections.',
  stat: 'a number: a span label, a strong value and an optional small note.',
  switch: 'on a checkbox, for a setting that is on or off.',
  tabs: 'buttons that switch views, the current one with aria-pressed="true".',
  toolbar: 'a line with a title or tabs at the start and actions at the end.',
};

export const appClassNames = Object.keys(appClasses);

const tool = `<div class="app">
  <div class="grid">
    <div class="card stat"><span>Read this week</span><strong id="total">0</strong><small>Goal 100 pages</small></div>
  </div>
  <form class="row" id="add">
    <label class="field">Pages<input name="pages" type="number" min="1" required></label>
    <button class="primary"><i data-lucide="plus"></i>Add</button>
  </form>
  <ul class="list" id="days"></ul>
  <div class="empty" id="none"><strong>No reading yet</strong><span>Add today’s pages to start.</span></div>
</div>
<script>
  let days = [];
  const draw = () => {
    total.textContent = days.reduce((sum, { pages }) => sum + pages, 0);
    none.hidden = days.length > 0;
    document.getElementById('days').replaceChildren(...days.map(({ date, pages }) => {
      const item = document.createElement('li');
      item.innerHTML = '<span class="grow"></span><span class="muted"></span>';
      item.children[0].textContent = pages + ' pages';
      item.children[1].textContent = date;
      return item;
    }));
  };
  add.onsubmit = async (event) => {
    event.preventDefault();
    days = [{ date: new Date().toLocaleDateString(), pages: Number(add.pages.value) }, ...days];
    add.reset();
    draw();
    await lab.store.set('days', days);
  };
  lab.store.get('days').then((saved) => { days = saved ?? []; draw(); });
</script>`;

export const appGuide = [
  'Use artifact_create when an interactive app, tool, chart, game, or visual would help more than text, and artifact_update with small edits to change one; use a ```mermaid code block for simple diagrams. The user knows artifacts as apps, so call them apps when you talk to them.',
  'Apps run in a sandbox with no network access, so put all data, CSS, and JavaScript inline and never load external scripts, fonts, or images. Two libraries are available: Chart.js 4 at <script src="/frame/vendor/chart.js"></script> and D3 7 at <script src="/frame/vendor/d3.js"></script>. To show an image from the user\'s library, write lab-image: and its library id literally as the URL, such as <img src="lab-image:42" alt="…"> or url(lab-image:42) in CSS. From a click handler, lab.send(text) puts a follow-up message in the user\'s message box.',
  'An app should look like part of Lab: calm, flat, and mostly black, white and gray. Plain HTML is already styled to match, in light and dark, so write semantic elements (button, input, select, table, progress, dialog, details, h2) and little CSS of your own. These classes are ready to use:',
  Object.entries(appClasses)
    .map(([name, use]) => `- ${name}: ${use}`)
    .join('\n'),
  `For color, use only these variables, which follow the user's theme: ${appVariables.join(', ')}. --chart-1 to --chart-6 are the colors for data and highlights, in that order; text in them stays readable. Never write a hex, rgb or named color, a gradient, a shadow or a font. For an icon, write <i data-lucide="check"></i> with a common Lucide name; never use emoji as icons.`,
  `Rules:
- Lab already shows the app's title above it, so don't repeat it, and don't explain how the app works.
- Keep the page background transparent. The app is as tall as its content, so don't use vh units or position: fixed, except in a game.
- Use the default text sizes. Spacing is 4, 8, 12, 16 or 24px. Everything must fit a 320px wide phone.
- Write in sentence case, with no exclamation marks. Name a button for what it does, such as “Add expense”.
- Open ready to use, with believable starting values in a calculator or chart, and an empty class in a tracker with no entries.
- Round every number you show. Label every field.
- Chart.js already has Lab's fonts and colors, so set only the data and what the chart needs. Put its canvas in a chart box with maintainAspectRatio: false.
- Put style first and script last.`,
  "A game, an invitation or a poster may have its own look. Keep Lab's buttons and text around it, and read colors for a canvas with getComputedStyle, again on the window's themechange event. If the user asks for a look, that always wins over these rules.",
  `When someone may want to adjust how an app looks or a number it starts from, list 1 to 6 controls in it. Lab draws them, so never build a settings panel for this:

\`\`\`html
<script type="application/json" id="lab-tweaks">
[{"type":"color","name":"accent","label":"Accent","value":0},
{"type":"choice","name":"gap","label":"Spacing","value":"16px","options":[{"label":"Compact","value":"8px"},{"label":"Roomy","value":"16px"}]},
{"type":"range","name":"goal","label":"Daily goal","value":20,"min":5,"max":100,"step":5}]
</script>
\`\`\`

Each one sets a CSS variable, here --tweak-accent, --tweak-gap and --tweak-goal. A color is 0 for plain black, or white in dark mode, or 1 to 6 for a chart color, and a range can have a unit of px, rem or %. Use them in CSS, such as :root{--tint:var(--tweak-accent)} to color the main button and progress, or read one in a script with getComputedStyle, again on themechange.`,
  `For example, a reading log:

\`\`\`html
${tool}
\`\`\``,
].join('\n\n');

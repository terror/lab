import { useDark } from '@/lib/feel/theme';
import { APP_KIT } from '@lab/server/app-kit';

import preview from '../../../.storybook/preview';
import { framed } from './frame-theme';

function App({ html }: { html: string }) {
  const dark = useDark();

  return (
    <iframe
      className='h-150 w-180 max-w-full border-0'
      sandbox=''
      srcDoc={framed(html, { dark, fill: true, kit: APP_KIT })}
      style={{ colorScheme: dark ? 'dark' : 'light' }}
      title='App'
    />
  );
}

const meta = preview.meta({
  component: App,
  title: 'Patterns/Apps',
});

export const Tracker = meta.story({
  args: {
    html: `<main class="app">
      <div class="toolbar">
        <div class="tabs"><button aria-pressed="true">Week</button><button aria-pressed="false">Month</button></div>
        <button class="primary">Add expense</button>
      </div>
      <div class="grid">
        <div class="card stat"><span>Spent</span><strong>$1,284</strong><small>$96 less than last week</small></div>
        <div class="card stat"><span>Left</span><strong>$416</strong><progress aria-label="Spent" max="100" value="68"></progress></div>
      </div>
      <ul class="list">
        <li><span class="grow">Groceries</span><span class="badge">Food</span><span>$84</span></li>
        <li><span class="grow">Train ticket</span><span class="badge">Travel</span><span>$32</span></li>
      </ul>
      <div class="empty"><strong>No receipts yet</strong><span>Add one to see it here.</span></div>
    </main>`,
  },
});

export const Form = meta.story({
  args: {
    html: `<main class="app">
      <form class="card">
        <div class="row">
          <label class="field">Name<input placeholder="Groceries"></label>
          <label class="field">Category<select><option>Food</option></select></label>
        </div>
        <label class="row"><input type="checkbox" checked>Repeat every week</label>
        <label class="row"><input class="switch" type="checkbox" checked>Remind me</label>
        <label class="field">Limit<input type="range"></label>
        <div class="row"><button class="primary">Save expense</button><button>Cancel</button><button class="quiet">Skip</button><button class="danger">Delete</button></div>
      </form>
    </main>`,
  },
});

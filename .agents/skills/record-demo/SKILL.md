---
name: record-demo
description: Record a polished demo video of Lab for a pull request description, with a visible cursor and clicks, captions, keycaps, zooms and a fade. Use when a PR changes what Lab shows or fixes a bug people could see, and needs a before and after, and to verify any server or web change end to end. The videos are only for PR descriptions and the changelog page, not for the README or release posts.
---

# Record a demo

`record.ts` builds Lab from a checkout and serves it on a free port, with its own
database, a signed-in demo admin and a scripted model, then drives a headless
browser through a script and records it. Nothing appears on screen, and it cleans up
after itself. It needs `ffmpeg`, the local Postgres from `just services`, and
Playwright's browser. Every worktree shares it, so keep the versions others use:
`PLAYWRIGHT_SKIP_BROWSER_GC=1 bunx playwright install chromium-headless-shell` in
`apps/web`.

```sh
bun .agents/skills/record-demo/record.ts demo.ts after.mp4
bun .agents/skills/record-demo/record.ts demo.ts before.mp4 --repo ../lab-before
```

`--repo` is the checkout to record. For the before, add a worktree of
`origin/master` and run `bun install` in it. Keep scripts and videos in a
temporary directory; never commit them.

## Script

```ts
export default {
  replies: [
    { tools: [{ name: 'ask_user', arguments: { question: 'When?', options: ['March', 'April'] } }] },
    'April it is.',
  ],
  setup: async ({ api }) => {
    const { id } = await api('POST', '/conversations', { content: 'Plan a trip' });

    return `/c/${id}`;
  },
  run: async (demo) => {
    await demo.caption('Answer right from the chat');
    await demo.zoom(demo.app.getByRole('button', { name: 'April' }));
    await demo.click(demo.app.getByRole('button', { name: 'April' }));
    await demo.zoom();
  },
};
```

- `setup` runs before recording. It may return the path to open.
- `replies` are the model's turns, in order: a string, or an object with
  `text`, `thinking`, `tools`, `wait` (ms before it starts) or `error`. When
  they run out it says "Done."

| Option | Default | |
| --- | --- | --- |
| `path` | `/` | where to start |
| `size` | `{ width: 1120, height: 720 }` | use a width of 390 for a phone |
| `people` | none | names of other people, for shared chats |
| `speed` | `90` | tokens per second |
| `theme` | `light` | or `dark` |
| `title` | `Weekend trip` | the title new chats get |

| Action | |
| --- | --- |
| `app` | the Playwright frame Lab runs in; find elements with it |
| `click`, `move` | glide the cursor to a locator |
| `type`, `press` | type text; press keys such as `Meta+Enter`, shown as keycaps |
| `caption`, `zoom` | show text or zoom to a locator; call with nothing to end it |
| `wait` | pause, in ms |
| `open` | go to a path |
| `api` | call Lab's API as the demo admin |
| `offline`, `online` | stop and start answering requests |
| `restart` | restart the server and chat engine, as a deploy does |
| `page`, `context` | Playwright's, for `context.route` to slow or fail a request |

## Verify a change

A script can check a change nobody can see. Throw when a result is wrong and the
command prints the error and exits with 1:

```ts
export default {
  run: async ({ api, restart }) => {
    const { id } = await api('POST', '/conversations', { content: 'Plan a trip' });

    await api('PATCH', `/conversations/${id}`, { title: 'Portugal' });
    await restart();

    const { title } = await api('GET', `/conversations/${id}`);

    if (title !== 'Portugal') {
      throw new Error(`the title is ${title} after a restart`);
    }
  },
};
```

Go by the exit code, because the server can log lost database connections while it
shuts down. `process.env.DATABASE_URL` is the demo's own database, for checking
rows. Run the script on `origin/master` with `--repo` too, to see it fail without a
fix.

To look around by hand, or with a browser or a phone, keep a demo Lab running:

```sh
bun .agents/skills/record-demo/serve.ts demo.ts --port 4917
```

It runs `setup`, prints its address and signs everyone in as the demo admin.
`/__lab/offline`, `/__lab/online` and `/__lab/restart` do what the actions do. Stop
it with Ctrl-C or `kill`, so it drops its database.

## Make it good

- Show one change in 5 to 10 seconds, starting just before it.
- Write captions of two to six words that say what the viewer gets. Use the
  same steps for the before, and captions that are true of both.
- Zoom once, only where the change is small. Leave 0.5 s between a result
  appearing and the next step.
- If the bug needs bad timing, make it with `context.route`, `offline` or
  `wait`, and record the before first to prove it shows the bug.
- Record one video at a time. Two builds in one checkout stop each other, and
  several demos at once use up Postgres's connections.
- The recorder turns page transitions off, so look at those in a browser or on a
  phone instead.
- Look at the contact sheet written beside the video (`after.png`) and fix what
  is wrong before attaching it.

The after video also plays on the changelog page, next to its title and
description, so it has to make sense without the before. The `deliver-work` skill
says how to attach it and add it there.

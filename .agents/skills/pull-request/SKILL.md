---
name: pull-request
description: Open, update or merge a Lab pull request the way this repository likes them, with one focused change, a one-sentence description, and before and after videos for anything visible. Use when asked to open, write, describe, update or merge a pull request.
---

# Pull request

A reviewer should know what changed from the title and see it from the video.

## Scope

- One idea per pull request, in one signed commit. If the description needs
  "also", split it.
- Branch from `origin/master`. For changes that depend on each other, use
  `gh stack`.
- A bug fix comes with a test that fails without it.
- Run `bunx oxfmt apps packages`, `bun run lint`, `bun run check`,
  `bun run knip` and the tests of the packages you changed.

## Title

Say what the change does, as an instruction in sentence case, with no prefix or
full stop. It becomes the commit on master and the heading in Lab's changelog.

| Good | Bad |
| --- | --- |
| Reconnect an open chat after Lab restarts | fix: SSE bug |
| Keep what you type while something is sending | Refactor composer.tsx |

## Description

The first paragraph appears word for word in Lab's changelog, so make it one
sentence that anyone using Lab understands: what is different now. For a fix, a
second sentence may say what went wrong before.

No headings, file names to tour, test plans, check results or AI attribution.
The diff and CI show the rest.

Add the `user-facing` label to anything people can notice. Without it the
change stays out of the changelog.

## Show it

Anything people can see needs a visual, bug fixes included, and nothing else
does.

| Change | Attach |
| --- | --- |
| A bug people could see | Before and after videos, the before showing the bug |
| Something behaves, moves or flows differently | Before and after videos |
| Something only looks different | Before and after screenshots |
| Something new, with no before | One video of it being used |

- Record with the `record-demo` skill. Before is `origin/master` and after is
  the branch, with the same steps, size, theme and data.
- Add a phone-width one if the layout changes there.
- Look at the frames before attaching them.
- Use demo data, never real chats, names or keys, and never commit the
  recordings.

## Open it

Write the description to a file beside the recordings:

```md
An open chat now picks up where it left off after Lab restarts.

| Before | After |
| --- | --- |
| [before](before.mp4) | [after](after.mp4) |
```

```sh
gh pr create --base master --title TITLE --body-file body.md \
  --label user-facing --attach before.mp4 --attach after.mp4
```

GitHub plays only bare video URLs, so replace each `[name](URL)` with `URL`
through `gh pr edit --body-file`. `gh` can print hints beside the body it reads
back; keep them out of the description.

## Finish

- Read the pull request once as a reviewer: the title, the description, the
  video, then the diff. Every removed line should be one you meant to remove.
- Follow CI with `gh pr checks N --watch` and fix what fails.
- When the change grows, update the title, description and recordings to match.
- Squash merge once CI is green. Every merge deploys, so leave it open if it
  needs a decision, and ask before a change that drops or rewrites data.

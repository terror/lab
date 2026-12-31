---
name: deliver-work
description: Deliver a finished change to Lab by verifying it end to end, then opening, updating or merging its pull request the way this repository likes them, with one focused change, a one-sentence description, before and after videos for anything visible, and an entry on the changelog page. Use when a change is ready to hand over, and when asked to verify it or to open, write, describe, update or merge a pull request.
---

# Deliver work

Know that the change works before anyone reviews it. A reviewer should then know
what changed from the title and see it from the video.

## Scope

- One idea per pull request, in one signed commit. If the description needs
  "also", split it.
- Branch from `origin/master`. For changes that depend on each other, use
  `gh stack`.
- A bug fix comes with a test that fails without it.
- Run `bunx oxfmt apps changelog packages`, `bun run lint`, `bun run check`,
  `bun run knip` and the tests of the packages you changed.

## Verify it

Verify every change end to end before you open the pull request, including the
ones nobody can see. Passing tests show that the parts work, not that Lab does.

- Run the real thing from your branch and reach the change the way a person, the
  agent or a deploy would. Don't mock what you changed.
- Check the result where it ends up, such as the API's answer, the row in
  Postgres or the page after a reload, not only that nothing failed.
- For a fix, reproduce the bug on `origin/master` first, then run the same steps
  on the branch. For a refactor, both should give the same result.
- Try what the change could break too, such as a failed request, a restart or
  chats saved before it.

| Change | Verify |
| --- | --- |
| Server or web | Run a `record-demo` script that throws when a result is wrong, even if you don't need the video |
| Database schema | Migrate a local database that already has data in it |
| CLI or desktop app | Build it and use it with a local Lab |
| Build, CI, script or skill | Run it, or follow it, as its next user will |

Use demo data and a local Lab, never production. If you change anything after
verifying, verify it again. If part of it can't be verified, such as something
that needs a real phone or account, say which part and leave the pull request
open.

## Title

Say what the change does, as an instruction in sentence case, with no prefix or
full stop. It becomes the commit on master and the heading in Lab's “What's new”.

| Good | Bad |
| --- | --- |
| Reconnect an open chat after Lab restarts | fix: SSE bug |
| Keep what you type while something is sending | Refactor composer.tsx |

## Description

The first paragraph appears word for word in Lab's “What's new”, so make it one
sentence that anyone using Lab understands: what is different now. For a fix, a
second sentence may say what went wrong before.

No headings, file names to tour, test plans, check results or AI attribution.
The diff and CI show the rest. Say how you verified the change when you report
back, not here.

Add the `user-facing` label to anything people can notice. Without it the
change stays out of “What's new”.

## Show it

Anything people can see needs a visual, bug fixes included, and nothing else
does. A change without one still has to be verified.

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

## Add it to the changelog

The page at `/changelog` lists every change that affects people who use or host
Lab. Each one is a file in `changelog`, named after the day and the pull request,
so it can only be written once the pull request is open. Every `user-facing` pull
request needs one before it is merged, at `changelog/YYYY-MM-DD/NUMBER.md`:

```md
# Open chats reconnect after Lab restarts

An open chat now picks up where it left off after Lab restarts. Before, you had
to reload the page.

https://github.com/user-attachments/assets/ID
```

- The title says what is different for people, not what to do to the code. Don't
  copy the pull request's title.
- The description is one or two sentences that make sense to someone who never
  saw the code: what they can do or will notice now, and for a fix, what went
  wrong before.
- The video is optional and there is at most one: the after video, using the URL
  GitHub gave it in the description. Leave out screenshots and before videos.
- Run `bunx oxfmt changelog`, amend the signed commit and push it with
  `--force-with-lease`. A file in another shape fails the tests.
- A change that undoes an earlier one gets its own entry. Leave the old one.

## Finish

- Read the pull request once as a reviewer: the title, the description, the
  video, then the diff. Every removed line should be one you meant to remove.
- Follow CI with `gh pr checks N --watch` and fix what fails.
- When the change grows, verify it again and update the title, description,
  recordings and changelog entry to match.
- If it is merged on a later day, move the changelog entry to that day first.
- Squash merge once it is verified and CI is green. Every merge deploys, so leave
  it open if it needs a decision, and ask before a change that drops or rewrites
  data.

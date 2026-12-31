---
name: audit-code
description: Audit Lab’s code for bugs, structure, dead code, performance, security or outdated dependencies, then fix what holds up through merged pull requests. Use for a deep audit, bug bash, refactoring or cleanup pass, code health check, dependency update or security review of the whole codebase or a large part of it.
---

# Audit the code

An audit is worth what it fixes. Findings are often wrong or overstated, so most of
the work is proving them.

## Before

1. Update `origin/master` and work from a fresh worktree of it with its dependencies
   installed, so reviewers can read the libraries too.
2. Save a baseline: the tests, `bun run lint`, `bun run check`, `bun run knip` and
   the last CI runs on `master`. Failures you find later may already be there.
3. Read what earlier audits found and what was decided, in your memory if you have
   one, open pull requests and recent commits. Don't bring back what was turned down.
4. Tell other running sessions which files you will change, and ask what they hold.

## Look

Send read-only agents, each with one area, the list of settled decisions and what
counts as a finding: the file and line, how it goes wrong step by step, and a failing
test or a measurement. For a full pass, give each a fixed list of files and have them
say how far they got.

Change the angle on every round, because each one finds things the last one missed:

1. By file, reading everything.
2. By area, following what a person does from start to end.
3. By kind of problem: something it depends on failing halfway, two at once, state that
   isn't reset, restarts, every kind of chat (shared, forked, side, scheduled, trashed),
   and changes from the last few days.

The parts that broke most are stopping, disconnecting and approving in
`apps/server/src/sandbox`, shared and forked chats in `apps/server/src/chats`,
connectors that never recover from a failed sign-in, and schedules around a restart.

Then have another agent try to refute each finding, and check the serious ones
yourself in the code. Merge the ones that share a cause.

## Decide

Fix bugs without asking. Ask first, in one numbered list with your recommendation in
each question, about:

- a new dependency
- saved data, or a feature people would lose
- anything that changes how Lab looks or behaves on purpose

A refactor is worth it when the next tool, setting, table or page touches fewer
places, and the compiler or lint catches a forgotten one. Prefer deleting code, a type
that rules a mistake out, an exhaustive `switch` with `assertNever` and a union in place
of several booleans. Drop a change that only adds a layer.

## Fix

- One idea per worktree and pull request, by `start-work` and `deliver-work`. Give
  parallel agents files that don't overlap, and review and check their work yourself.
- Write the failing test first. Drop a bug you can't reproduce, and say so.
- For a refactor, compare what comes out before and after: tool definitions, model
  requests, the API description, stored data. Account for every removed line and every
  removed test.
- Merge pure moves first, then one split at a time. Test the batch together on the
  newest `master` before you merge it.
- After changing every use of something, search again. There is usually one more.

## Dependencies

- Run `bun audit` and `bun outdated -r`, and `cargo update --dry-run --verbose` in
  `apps/cli` and `apps/desktop/src-tauri`. Respect the pins in `renovate.json`, and leave
  out releases that are only a few days old.
- Read the release notes of major versions, and look for features that could replace
  our own code.
- Keep libraries, build tools and CI actions in separate pull requests. For a library
  people can see, compare screenshots of every screen that uses it.
- Updating the chat engine, `@earendil-works/*`, can change saved chats, so
  follow “Risky changes” in `deliver-work`.

## Security

- Say who could do it, what they would get and how sure you are, and reproduce it
  through the real route on a production build.
- The repository is public. Keep a serious hole out of pull requests, issues and commit
  messages until the fix is ready to merge.
- Run a second audit with fresh agents afterwards that also attacks the fixes. One found
  a worse hole than the first.
- `apps/server/src/app.test.ts` calls every route as somebody else. When it names a new
  route as missing, give it real values to try, so the route is really tested. It doesn't
  notice a new field in a request that names somebody's record, so add that to
  `references` there.

## Finish

Check CI on `master`, the live version and Sentry. Then report what people will notice,
what was fixed, what you left alone and why, and a list called “Found but not fixed”.

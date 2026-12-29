---
name: start-work
description: Start a change to Lab in its own new worktree and carry it through to a pull request. Use at the start of any task that will edit this repository, such as a feature, a fix, a refactor or a docs change, and when asked to kick off or start work.
---

# Start work

Every change gets its own new worktree and its own pull request. Several people
and agents work in this repository at once, so the main checkout stays on
`master` and nobody edits, formats, stages or switches branches there.

## Set up

Pick a short name for the change, such as `sidebar-edge`, and use it for both the
worktree and the branch. Run this from the main checkout:

```sh
git fetch origin
git worktree add --no-track -b NAME .claude/worktrees/NAME origin/master
cd .claude/worktrees/NAME
bun install --frozen-lockfile
```

- Do this before the first edit. If you already edited the main checkout, move
  only your own changes over and leave everyone else's alone.
- Always start a new worktree. The ones already there belong to other work.
- Two unrelated requests are two worktrees and two pull requests. Use `gh stack`
  when one change depends on another.
- Worktrees share one stash, so make a commit on your branch instead of using
  `git stash`.
- A worktree has no `.env`. Tests and demo recordings don't need it. Never read
  it, print it or copy it.

## Find your way

| Path | What is there |
| --- | --- |
| `apps/web` | the web app, with shared components in `src/components/ui` |
| `apps/server` | the API, the chat engine and the MCP server |
| `apps/desktop` | the desktop app, a native window around the web app |
| `packages/protocol` | what the server and the apps share |
| `packages/harness` | the agent's prompts and extensions |
| `packages/app-kit` | what apps made in Lab run on |
| `packages/db` | the database schema and migrations |

Read the code around the change first, and search for everything else that uses
what you are changing: other screens, stories, tests and wording.

## Make the change

- Match what is already there. Reuse the components and wording of the nearest
  similar screen, and bring others of the same kind into line.
- Remove what the change leaves unused, including options, helpers and tests.
- Keep each test beside its file, as `foo.ts` and `foo.test.ts`. Write the fewest
  tests that cover the change.
- Prefer early returns or a lookup to nested or long ternaries.
- Keep `justfile` recipes in alphabetical order, with `default` first.
- Change the database schema in `packages/db/src`, then run
  `bun run db:generate` for the migration.

## Check it

Run the tests you touched while you work, then everything before you push:

```sh
bunx oxfmt apps packages
bun run lint
bun run check
bun run knip
(cd apps/web && bunx vitest run src/components/chat)
(cd apps/server && bun test src/chats)
```

Server tests need the local Postgres from `just services`.

## Hand it over

1. Commit on your branch. `master` accepts only signed commits, so if signing
   fails, stop and ask for the signing key to be unlocked. Never push an unsigned
   commit.
2. Open the pull request with the `pull-request` skill, and record anything
   people can see with `record-demo`.
3. Once it is merged, clean up from the main checkout:

```sh
git worktree remove .claude/worktrees/NAME
git branch -D NAME
```

Remove only worktrees you made.

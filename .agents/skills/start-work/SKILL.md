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
- Look for the same work first, in `gh pr list` and the newest commits on
  `origin/master`. If another session is changing the same files, tell it what you
  are touching.
- Two unrelated requests are two worktrees and two pull requests. Use `gh stack`
  when one change depends on another.
- Worktrees share one stash, so make a commit on your branch instead of using
  `git stash`.
- A worktree has no `.env`. Tests and demo recordings don't need it. Never read
  it, print it or copy it.

## Find your way

`AGENTS.md` says what each package is for and where to start for each kind of
change.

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
bunx oxfmt
bun run lint
bun run check
bun run knip
(cd apps/web && bunx vitest run src/components/chat)
(cd apps/server && bun test src/chats)
```

Server tests need the local Postgres from `just services`.

- Set `VITEST_BROWSER_PORT` to a number of your own for web tests. They use that
  port and the next one, and clash with another session's on the default.
- If unrelated tests fail, look at how busy the machine is and run them alone
  before you change anything.
- `git log --format=%G?` says `N` here for signed commits too. Use
  `git cat-file commit HEAD | grep -c '^gpgsig'`, and check again after a rebase.

Then verify the change end to end, even if nobody can see it, as the
`deliver-work` skill describes.

## Hand it over

1. Commit on your branch, also when you stop halfway. Work left uncommitted in a
   worktree has been lost. `master` accepts only signed commits, so if signing
   fails, stop and ask for the signing key to be unlocked. Never push an unsigned
   commit.
2. Open the pull request with the `deliver-work` skill, and record anything
   people can see with `record-demo`.
3. If people can notice the change, add its file to `changelog`, as the
   `deliver-work` skill describes.
4. Once it is live, clean up from the main checkout, as the very last step.
   Commands started in a folder that is gone don't run:

```sh
git worktree remove .claude/worktrees/NAME
git branch -D NAME
```

Remove only worktrees you made, along with the simulators, servers and
`lab_demo_` databases you started.

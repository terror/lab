---
name: cut-release
description: Release a new version of the Lab desktop app, the browser extension, the lab command and the self-hosting images, from the version bump to the Homebrew tap. Use when asked to release, cut or tag a version, or to update the Homebrew cask.
---

# Cut a release

One tag releases the Mac app, the browser extension, the `lab` command and the server
images for self-hosting.
A release is done when Homebrew has it too, which has been forgotten more than once.

The hosted Lab and the Mac app get web and server changes on every merge. People who host
Lab themselves get them only with a release, so those changes are rarely urgent, but they
belong in the notes.

## Prepare

1. See what changed since the last tag, and pick the next version:

   ```sh
   git fetch origin --tags
   LAST=$(git tag --sort=-creatordate | head -1)
   git log --oneline "$LAST"..origin/master -- apps/cli apps/desktop apps/extension apps/computer deploy
   git log --oneline "$LAST"..origin/master -- Dockerfile install.sh changelog
   git log --oneline "$LAST"..origin/master -- packages/db
   ```

2. Ask other running sessions whether `master` holds half of a larger change, such as a
   migration that should wait.
3. If packaging changed, run the workflow on the branch first with
   `gh workflow run release.yaml --ref BRANCH`. It only builds. Signing, images and
   publishing run for a tag alone.
4. Try what is new in the built Mac app, because tests don't open it.

## Bump

Set `version` in `apps/desktop/src-tauri/Cargo.toml` and for `lab-desktop` in its
`Cargo.lock`, two lines in all. `apps/cli` stays at 0.0.0. Deliver it as “Bump the
desktop app to X.Y.Z”, without the `user-facing` label.

Wait until CI on that commit on `master` is green. A release was once tagged on a commit
that failed.

## Tag

The tag's message becomes the release notes. Read the last one with
`git tag -l -n99 PREVIOUS` and keep its shape: a sentence on what is new, a few points in
people's words, how to update, and the first install on a Mac. If the version has a
migration, say how to go back.

```sh
git tag -s X.Y.Z COMMIT --cleanup=verbatim -F notes.md
git cat-file tag X.Y.Z | grep -c 'BEGIN SSH SIGNATURE'
git push origin X.Y.Z
```

There is no `v`, and the name has to match the version. Show the notes to the user before
you push, unless they already said to release.

## Check

Follow the Release workflow to the end, about ten minutes. If signing fails, nothing is
published and the job can run again. Then check that:

- `gh release view X.Y.Z --json assets` lists two `.dmg` files, two `.app.tar.gz` files,
  four `lab` programs, a `.zip` and an `.xpi` of the extension and `latest.json`, and
  `latest.json` names the new version
- `docker buildx imagetools inspect ghcr.io/terror/lab:X.Y.Z` has amd64 and arm64, and so
  does `X.Y.Z-computer`
- a self-hosted Lab on the previous version updates and still has its chats. Use a machine
  without a Lab, since the installer refuses to add a second: install with `LAB_VERSION` set
  to the previous version, start a chat, then run `./lab update` in its folder

## Homebrew

1. Clone `https://github.com/terror/homebrew-tap.git` into a temporary folder. Use HTTPS,
   and not an older clone.
2. Download both `.dmg` files and run `shasum -a 256` on them.
3. Change `version` and both checksums in `Casks/lab.rb`, and the version in the README's
   table, which may be several versions behind.
4. Open “Update lab to X.Y.Z”, wait for its checks, merge it, and close older pull requests
   for the cask.

The Mac app updates itself, so a fix to the updater shows only one version later. Tell
the user what was released, and what you couldn't try.

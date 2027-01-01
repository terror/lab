# Install

Lab runs in Docker on a Mac, a Linux computer or a server.

<!-- picture setup -->

You need:

- [Docker](https://docs.docker.com/get-docker), started, with Docker Compose.
  Docker Desktop has both.
- A model, either [your own](local-models.md) or [a hosted one](services.md).
  You can add it after you install.

## Run the installer

```sh
curl -fsSL https://raw.githubusercontent.com/terror/lab/master/install.sh | sh
```

It asks for your email, puts Lab in `~/lab` and starts it. When it’s done, it
prints a link. Open the link to choose your password, and you’re in as the
admin.

It also adds the `lab` command to your terminal, which works from any folder. If
your terminal doesn’t know it yet, the installer shows you the line to run.

The link opens only on the computer Lab runs on. On a server,
[give Lab an address](../running/address.md) first, then get a new link with
`lab people link`.

<!-- end -->

## What to do next

- [Connect other services](services.md), such as web search. Exa works without a
  key.
- [Give Lab a computer](computer.md), so it can run code and make documents.
- [Invite people](../running/people.md), and send them
  [First steps](../using/first-steps.md).

<!-- fold -->

## If you lose the link

It works once, for 7 days at most. Get a new one:

```sh
lab people link
```

<!-- fold -->

## What your computer needs

- A Mac, or Linux on an Intel, AMD or ARM processor. There is no version for
  Windows.
- At least 5 GB of free disk space. Lab warns you when there is less.
- More space and memory for what you add: [a computer for Lab](computer.md)
  takes about 2.5 GB of disk and up to 4 GB of memory, and
  [dictation](dictation.md) up to 3 GB of memory.
  [A model of your own](local-models.md) usually needs the most.

Lab starts again by itself after your computer restarts, as soon as Docker runs.
On a Mac, have Docker Desktop open when you sign in.

<!-- fold -->

## What’s in the folder

| File           | What it is                                   |
| -------------- | -------------------------------------------- |
| `lab`          | The command itself. Keep it here             |
| `.env`         | Your settings and secrets. Keep it private   |
| `compose.yaml` | Tells Docker what to run. Updates replace it |
| `backups`      | A backup from each day, for two weeks        |

Your chats and files are in Docker volumes, not in this folder.
[Backups](../running/backups.md) have a copy.

<!-- fold -->

## Choose the folder or port

Set these before the installer runs:

```sh
curl -fsSL https://raw.githubusercontent.com/terror/lab/master/install.sh |
  LAB_DIRECTORY=~/apps/lab LAB_PORT=4000 sh
```

One computer can run one Lab.

<!-- fold -->

## Remove Lab

This makes a last backup, then deletes Lab with all its chats and files. The
backups and your settings stay until you delete the folder.

```sh
lab uninstall
```

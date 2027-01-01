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

<!-- end -->
<!-- fold -->

## If you lose the link

The link works once, for 7 days. Get a new one:

```sh
cd ~/lab
./lab people link
```

<!-- fold -->

## What’s in the folder

| File           | What it is                                   |
| -------------- | -------------------------------------------- |
| `lab`          | The command you use to look after Lab        |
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

<!-- fold -->

## Remove Lab

This makes a last backup, then deletes Lab with all its chats and files. Backups
stay until you delete the folder.

```sh
cd ~/lab
./lab uninstall
```

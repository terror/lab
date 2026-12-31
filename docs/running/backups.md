# Updates and backups

## Update

```sh
cd ~/lab
./lab update
```

This gets the latest version, backs up Lab and starts the new one. Lab is off
while it makes the backup, which takes a few minutes if you have many files. If
the new one doesn’t start, Lab goes back to the version you had, with everything
as it was. Read what changed on the
[releases page](https://github.com/terror/lab/releases).

If an update was interrupted, for example by a power cut, `./lab start` finishes
it. `./lab status` tells you when that’s needed.

## Back up

Lab makes a backup every day and before each update, and keeps two weeks of them
in the `backups` folder. To make one now:

```sh
./lab backup
```

A backup holds every chat, file and setting. It isn’t encrypted, so keep it
private.

Copy the `backups` folder to another disk or computer now and then, together
with `.env`. Without the secrets in `.env`, Lab can’t read the keys saved in a
backup.

## Go back to a backup

```sh
./lab backups
./lab restore 2026-12-30T09-00-00.000Z
```

Lab stops, goes back to that moment and starts again. It first backs up what you
have now, so you can undo it. If the chats you have now are damaged, it puts
their files aside in a folder whose name starts with `damaged`.

If a restore is cut off, Lab finishes it the next time it starts, and puts the
chats it finds then in a folder that starts with `replaced`. Lab stays off until
it can finish. If the disk is full, free up space, and Lab tries again within a
minute. You can also restore another backup. If the backup is missing or
damaged, Lab starts with what is there.

Lab never deletes the `damaged` and `replaced` folders, so delete them once you
no longer need them.

A backup from a newer version may not work with an older one. To go back to an
older version, move to it first, then restore the backup from just before you
updated:

```sh
./lab update 0.12.0
./lab restore 2026-12-30T09-00-00.000Z
```

Anything you did after that backup isn’t in it.

This doesn’t work for 0.13.1 and 0.14.0, which can’t start with data from a
newer version.

## Move to another computer

1. Make a backup with `./lab backup`, then stop Lab with `./lab stop`.
2. Copy the whole `lab` folder to the new computer.
3. There, run the [installer](../start/install.md). It keeps your settings,
   starts Lab and shows the command that brings your chats back.
4. If the address is different, set it with `./lab address`.

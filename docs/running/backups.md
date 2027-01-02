# Updates and backups

Lab backs itself up every day. Updating takes one command, and if it goes wrong,
Lab goes back by itself.

## Update

```sh
lab update
```

Lab gets the new version, backs up, and starts again. It’s off while it makes
the backup, which takes a few minutes if you have many files. If the new version
doesn’t start, you’re back on the one you had, with everything as it was. Read
what changed on the [releases page](https://github.com/terror/lab/releases).

If an update was interrupted, for example by a power cut, `lab start` finishes
it. `lab status` tells you when that’s needed.

## Back up

Lab makes a backup about every 24 hours and before each update, and keeps two
weeks of them in the `backups` folder. To make one now, run `lab backup`.

<!-- picture backup -->

| In a backup                                | Copy it yourself                                          | Not in it                                                                  |
| ------------------------------------------ | --------------------------------------------------------- | -------------------------------------------------------------------------- |
| Everyone’s chats, files, apps and settings | `.env`, which has the secrets that unlock your saved keys | Files on [Lab’s computer](../start/computer.md) that aren’t in the Library |

<!-- end -->

**A disk can break.** Now and then, copy the `backups` folder and `.env` to
another disk or computer. Backups aren’t encrypted, so keep them private.

## Keep a copy somewhere else

Lab can copy a backup every day to a bucket at Amazon S3, Cloudflare R2 or
another service that works like S3. Make a bucket that only Lab uses, and a key
that can read, write and delete in it. Add them to the
[settings file](../reference/settings-file.md#a-bucket-for-backups) and run
`lab restart`:

```sh
LAB_BACKUP_S3_BUCKET=lab-backups
LAB_BACKUP_S3_ENDPOINT=https://ACCOUNT.r2.cloudflarestorage.com
LAB_BACKUP_S3_ACCESS_KEY_ID=…
LAB_BACKUP_S3_SECRET_ACCESS_KEY=…
```

Lab copies the newest backup right away, then one a day, and keeps two weeks of
them in the bucket. `lab logs` says “Copied the backup” each time, and says why
when it can’t.

To go back to a backup that is only in the bucket, download its folder into
`backups` first.

## Go back to a backup

```sh
lab backups
lab restore 2026-12-30T09-00-00.000Z
```

Lab stops, goes back to that moment and starts again. It backs up what you have
now first, so you can undo it.

## Go back to an older version

Move to that version first, then restore the backup from just before you
updated. Anything you did after that backup isn’t in it.

```sh
lab update 0.12.0
lab restore 2026-12-30T09-00-00.000Z
```

This doesn’t work for 0.13.1 and 0.14.0, which can’t start with data from a
newer version.

## Move to another computer

1. Make a backup with `lab backup`, then stop Lab with `lab stop`.
2. Copy the whole `lab` folder to the new computer.
3. There, run the [installer](../start/install.md). It keeps your settings,
   starts Lab and shows the command that brings your chats back.
4. If the address is different, [set the new one](address.md).

<!-- fold -->

## If a restore is cut off

Lab finishes it the next time it starts, and stays off until it can. If the disk
is full, free up space, and Lab tries again within a minute. You can also
restore another backup. If the backup is missing or damaged, Lab starts with
what is there.

<!-- fold -->

## Folders named damaged or replaced

If the chats you have are damaged when you restore, Lab puts their files aside
in a folder that starts with `damaged`. If a restore was cut off, the chats it
found are in one that starts with `replaced`. Lab never deletes these folders,
so delete them once you no longer need them.

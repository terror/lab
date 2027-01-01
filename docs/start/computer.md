# Give Lab a computer

Lab can have a computer of its own, where it runs code, makes charts and
documents, and works with files. One command sets it up next to Lab:

```sh
./lab computer
```

This downloads about 1 GB and takes about 2.5 GB of disk space. The computer
uses little memory until Lab works on it, and at most 4 GB. Python, Node.js,
LibreOffice and other common tools are ready to use, and Lab adds packages with
pip and npm when it needs them.

<!-- fold -->

### If you’d rather not run it yourself

Connect [Vercel Sandbox](https://vercel.com/sandbox) in Settings, then
Providers. When you have both, Lab uses its computer here.

## Who can use it

Only the admin, at first. To let everyone use it, add this to the
[settings file](../reference/settings-file.md) and run `./lab restart`:

```sh
LAB_COMPUTER_USERS=everyone
```

Each person has their own files there, which the others can’t open. They do
share its memory and disk space.

## What it can reach

The computer has no network of its own. It can’t see your files, your home
network or Lab’s database, and everything it gets from the internet goes through
Lab. Each person chooses what Lab lets through in Settings, then Computer:

<!-- picture reach -->

- **Ask first**: Lab can download packages, and code from GitHub. It asks you
  before a command reaches any other site.
- **Full**: Any site on the internet.
- **None**: Nothing.

<!-- end -->
<!-- fold -->

### How strong the wall is

It isn’t as strong a wall as a separate machine, because a container shares the
core of the system it runs on. Give it to people you trust, and keep Docker and
your computer up to date.

## Turn it off

```sh
./lab computer off
```

Its files stay for next time. To delete them too, run
`docker volume rm lab-server_computers`.

[Backups](../running/backups.md) don’t include files on the computer. Ask Lab to
save the ones you want to keep to your library.

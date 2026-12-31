# Scripts

Use Lab from your own TypeScript or JavaScript, with everything the
[`lab` command](command-line.md) can do with chats, projects, apps and settings.

## Set it up

On the computer that will run your scripts, install the `lab` command and
[sign in](command-line.md#from-another-computer). Then have it write the file
your scripts use:

```sh
lab sdk > lab.ts
```

It needs nothing else, and runs in Bun, Deno, and Node 22.18 or newer. Save this
next to it as `hello.ts`:

```ts
import { connect } from './lab.ts';

const lab = connect();

const { chat, text } = await lab.ask('What should we cook tonight?');

console.log(text);

await lab.chats.rename({ chat, title: 'Dinner' });
```

```sh
node hello.ts
```

A script acts as the person who signed in, so it can do everything you can. Only
run scripts you trust.

## What you can do

Commands of `lab` have a function: `lab chats pin 12` is
`lab.chats.pin({ chat: 12 })`, and `lab projects add-file` is
`lab.projects.addFile()`. Your editor shows what each one takes and gives back.
Only looking after Lab itself, such as backups, inviting people and connecting
providers, is left to `lab`. Unlike `lab`, a script isn’t asked before it
deletes something for good.

To carry on in a chat, or show the answer while Lab writes it:

```ts
await lab.ask('Something without fish', {
  chat,
  onText: (text) => process.stdout.write(text),
});
```

Ask one thing at a time in a chat. In a chat you share, Lab only answers when
you mention `@Lab`. You can wait for up to 20 answers at once, including those
in your open tabs.

When Lab refuses something, the function throws a `LabError` that says why.

## Keep it up to date

The file fits the version of Lab that made it. When you update Lab, make it
again to get what’s new.

You stay signed in as long as a script or `lab` uses Lab every few days. For a
script that runs once a week or less, run something like `lab chats` every day
too.

To use an account from somewhere else, such as a secret, pass it to `connect`:

```ts
const lab = connect({
  cookie: process.env.LAB_COOKIE ?? '',
  origin: 'https://lab.example.com',
});
```

The cookie is in `~/.config/lab/account.json` after you sign in. Whoever has it
can use Lab as you, so keep it as safe as a password.

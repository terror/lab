# When something is wrong

Start with the check-up. It looks at the usual causes and says how to fix each
one.

```sh
lab doctor
```

It answers with a line for each thing it checked:

```text
ok       Lab is running
ok       New chats use local/gemma4:26b-a4b-it-qat
ok       People open Lab at https://lab.example.com
problem  There is no backup from the last two days. Run `lab backup`.
```

If it finds nothing, look for your problem here.

## Lab itself

<!-- fold -->

### Your terminal doesn’t know `lab`

Open a new terminal window first. If that doesn’t help, run the
[installer](../start/install.md#run-the-installer) again. It leaves your Lab as
it is, puts the command back in `~/.local/bin` and shows what to add if your
terminal doesn’t look there.

<!-- fold -->

### It doesn’t start

Check that Docker is running, then run `lab doctor` to see the end of the log.

- **After an update**, Lab usually goes back by itself. If it didn’t,
  [go back to the older version](backups.md#go-back-to-an-older-version).
- **After you changed `.env`**, look for “Invalid environment variables” in the
  log. It names the line to fix. A setting with nothing after the `=` counts as
  wrong too, so remove it.
- **“The disk is full”** means just that. Free up space, then run `lab restart`.
- **“Something else already uses port 3000”**: install with
  [another port](../start/install.md#choose-the-folder-or-port).

<!-- fold -->

### It’s off after the computer restarts

Lab starts when Docker does. On a Mac, have Docker Desktop open when you sign
in. After `lab stop`, Lab stays off until you run `lab start`.

<!-- fold -->

### You can’t sign in

Get a new link with `lab people link`. It works even if you forgot your
password, as long as Lab is running.

If the page opens but signing in fails, open Lab at the exact address
`lab status` shows. Another address for the same computer doesn’t work.

<!-- fold -->

### A link to choose a password doesn’t open

- It works once, for 7 days.
  [Make a new one](people.md#when-someone-forgets-their-password).
- If it starts with `http://localhost`, it opens only on the computer Lab runs
  on. [Give Lab an address](address.md), then make a new link.

<!-- fold -->

### You can’t open it on your phone

Use the address `lab address` shows. It has to start with `https`. With
Tailscale, check that it’s on, on both the phone and the computer.

## Answers

<!-- fold -->

### Lab can’t reach your model server

- Check that the server is running and that the port is right.
- On Linux, the server has to
  [listen to more than its own computer](../start/local-models.md#on-linux).

<!-- fold -->

### Answers are slow

The first answer in a chat
[takes longest](../start/local-models.md#why-the-first-answer-is-slow) with a
local model. If all of them are slow, the model may not fit in your computer’s
memory. Try a smaller one, and test it:

```sh
lab models test local/qwen3.5:9b
```

<!-- fold -->

### Lab says it did something, but didn’t

Small models sometimes do that. Turn up Thinking in the model menu, or pick a
larger model.

<!-- fold -->

### Lab says it can’t search, draw or run code

Nothing is connected for that yet.
[Connect other services](../start/services.md) lists what each thing needs.
Lab’s computer is only for the admin until you
[let everyone use it](../start/computer.md#who-can-use-it), and it isn’t used in
shared chats.

<!-- fold -->

### “You’ve used this month’s limit”

The admin can [raise it](people.md#limits). It starts again next month.

## Phones and the microphone

<!-- fold -->

### Notifications don’t arrive

They’re off at first, and it’s a switch on each device.
[Put Lab on your phone](../using/phone.md#turn-on-notifications) has the steps,
and what an iPhone needs.

<!-- fold -->

### There is no microphone button

It needs an address that starts with `https`. On an iPhone’s home screen it also
needs [a speech server](../start/dictation.md#keep-it-at-home).

## Still stuck

Watch what Lab is doing while you try again:

```sh
lab logs
```

Then [open an issue](https://github.com/terror/lab/issues) with what you did and
what happened. Leave out anything private, such as names, links and keys.

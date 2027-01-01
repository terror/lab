# Use the Mac app

The Mac app is Lab in its own window, with notifications and a menu bar icon. It
can also let Lab work in a folder on your Mac.

<!-- picture folder -->

## Get it

```sh
brew install --cask terror/tap/lab
```

You can also download it from the
[releases page](https://github.com/terror/lab/releases/latest). It needs macOS
13 or newer.

macOS blocks it the first time you open it, because Apple hasn’t checked it. To
allow it, go to System Settings, then Privacy & Security, and click Open Anyway.

## Connect it to your Lab

The app asks for the address of your Lab. Enter the one you use in your browser,
such as `lab.example.com`, or `localhost:3000` on the computer that runs Lab.
Then sign in. Lab opens your browser for it, and brings you back.

Other computers need an address that starts with `https`. If yours has none yet,
[give Lab an address](../running/address.md).

## Ask from anywhere

Press `⌥ ⇧ Space` in any app to open a small message box on top of it. Type your
question and press `↵`, and the chat opens in Lab. `Esc` closes the box and
takes you back to what you were doing. What you typed is still there next time.

The app has to be running, but its window can be closed. If another app uses the
same keys, choose others in Settings, then Shortcuts, or turn it off there.

## Let Lab work in a folder

Lab can read and change files on your Mac, and run commands there. You don’t
need the admin for this.

1. In the app, go to Settings, then Computer, and turn on This Mac.
2. Choose the folder. Pick one for the work at hand, not your whole home folder.
3. In a chat, ask for what you need, such as “Rename these photos by date”.

Lab reads what is in the folder without asking. Before it changes a file or runs
a command, **your Mac** asks you, and shows the change or the command.

- **Commands aren’t held to the folder.** They run as you, with all your files
  and accounts, so read them before you press Run.
- **There is no undo.** Lab can’t bring back a file it changed. Work on a copy
  if it matters.
- It works only while the app is open. To end it, turn off This Mac.

If Lab also has [its own computer](computer.md), pick where a chat works in the
message box.

## In the menu bar

The flask shows whether Lab is working, needs you or is done. Click it for the
chats that are running or waiting. Closing the window keeps Lab there, so
notifications still arrive once you turn them on in Settings, then
Notifications.

The app updates itself and tells you when to restart it.

<!-- fold -->

## Switch to another Lab

Choose **Use another Lab…** in the **Lab** menu. The app starts again with the
other one. If you let Lab work in a folder on your Mac, choose the folder again,
because the new Lab doesn’t get access by itself.

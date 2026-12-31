# Use the Mac app

The Mac app is Lab in its own window, with notifications, shortcuts and a menu
bar icon. It can also let Lab work in a folder on your Mac.

```sh
brew install --cask terror/tap/lab
```

You can also download it from the
[releases page](https://github.com/terror/lab/releases/latest).

macOS blocks it the first time you open it, because Apple hasn’t checked it. To
allow it, go to System Settings, then Privacy & Security, and click Open Anyway.

## Connect it to your Lab

The first time you open it, the app asks for the address of your Lab. Enter the
one you use in your browser, such as `localhost:3000` on the computer that runs
Lab, or `lab.example.com`. Other computers need an address that starts with
`https`, which [Open Lab on your phone](../running/address.md) explains how to
get.

Then sign in. Lab opens your browser for it, and brings you back.

## Switch to another Lab

Choose **Use another Lab…** in the **Lab** menu. The app starts again with the
other one. If you let Lab work in a folder on your Mac, choose the folder again,
because the new Lab doesn’t get access by itself.

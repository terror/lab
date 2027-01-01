# People

Lab is for a small group who trust each other, such as a family. Everyone has
their own chats, and your keys pay for all of them.

## Invite someone

<!-- picture strip people -->

1. **You make a link.** In Settings, then Workspace, press Invite person and
   enter their email.
2. **They choose a password.** Send them the link yourself, because Lab doesn’t
   send emails. It works once, for 7 days.
3. **They’re in.** [First steps](../using/first-steps.md) shows them around.

<!-- end -->

From a terminal, it’s:

```sh
./lab people invite sam@example.com
```

[Give Lab an address](address.md) before you invite anyone. Without one, the
link opens only on the computer Lab runs on.

## Limits

Each person can spend $20 a month on your keys, unless you change it. Models on
your own computer cost nothing, and you have no limit yourself. Who spent how
much is in Settings, then Workspace.

```sh
./lab people limit sam@example.com 50
```

## When someone forgets their password

Make a new link for them. Leave out the email to make one for yourself.

```sh
./lab people link sam@example.com
./lab people link
```

A new password signs them out everywhere else and disconnects their coding
agents.

## When someone leaves

|                  | Suspend | Remove                         | Delete forever |
| ---------------- | ------- | ------------------------------ | -------------- |
| They can sign in | No      | No                             | No             |
| Their chats      | Kept    | Kept for 30 days, then deleted | Deleted now    |
| You can undo it  | Yes     | Yes, for 30 days               | No             |

It’s all in the menu beside their name in Settings, then Workspace, or:

```sh
./lab people suspend sam@example.com
./lab people remove sam@example.com
./lab people restore sam@example.com
```

## What you can and can’t see

Lab shows you who uses it and what they spend, never their chats, files or
memories. But everything is stored on your computer and in its backups, and it
isn’t encrypted there. Tell people that.
[Who can see what](../using/sharing.md#who-can-see-what) says it plainly.

<!-- fold -->

## Sign in with Google instead

To use Google accounts instead of passwords, make an OAuth client in the
[Google Cloud console](https://console.cloud.google.com/apis/credentials) with
your address followed by `/api/auth/callback/google` as its redirect address.
Put both of its details in `.env`:

```sh
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
```

Then run `./lab restart`. Passwords stop working while Google is on. People
still need an invite, and sign in at your address with the account you invited.

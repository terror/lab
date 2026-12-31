# People

Lab is for a small group who trust each other, such as a family. Everyone has
their own chats, and the admin’s keys pay for all of them.

## Invite someone

In Settings, then Workspace, enter their email. Or run:

```sh
./lab people invite sam@example.com
```

Send them the link you get. It works once, for 7 days, and lets them choose a
password.

## When someone forgets their password

Make a new link for them. Leave out the email to make one for yourself.

```sh
./lab people link sam@example.com
./lab people link
```

A new password signs them out everywhere else and disconnects their coding
agents.

## Limits

Each person except the admin can spend up to an amount each month. Models on
your own computer cost nothing.

```sh
./lab people limit sam@example.com 20
```

## Pause or remove someone

```sh
./lab people suspend sam@example.com
./lab people remove sam@example.com
./lab people restore sam@example.com
```

Suspending keeps everything and stops them from signing in. Removing also
deletes their chats after a while, and `./lab people` shows when. Until then you
can restore them.

## Sign in with Google instead

To use Google accounts instead of passwords, make an OAuth client in the
[Google Cloud console](https://console.cloud.google.com/apis/credentials) with
your address followed by `/api/auth/callback/google` as its redirect address.
Put its details in `.env`:

```sh
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
```

Then run `./lab restart`. Passwords stop working while Google is on.

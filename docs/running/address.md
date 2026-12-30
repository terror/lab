# Open Lab on your phone

After you install it, Lab opens only on the computer it runs on. To use it on
phones and other computers, give it an address that starts with `https`.
Notifications and dictation need that too.

## With Tailscale

[Tailscale](https://tailscale.com) connects your devices privately, so nobody
else can open your Lab. Install it on the computer that runs Lab and on each
phone, then:

```sh
tailscale serve --bg 3000
```

It prints an address such as `https://computer.example.ts.net`. The first time,
it may ask you to turn on HTTPS for your account. Tell Lab about the address:

```sh
cd ~/lab
./lab address https://computer.example.ts.net
```

## With your own domain

Put a web server that handles HTTPS in front of Lab. With
[Caddy](https://caddyserver.com), this is the whole configuration:

```text
lab.example.com {
  reverse_proxy 127.0.0.1:3000
}
```

```sh
./lab address https://lab.example.com
```

Anyone can now see the sign-in page, but only people you invite get in.

## Put it on the home screen

Open the address on your phone.

- **iPhone:** in Safari, tap Share, then Add to Home Screen.
- **Android:** in Chrome, open the menu, then tap Add to home screen.

Open Lab from there and turn on notifications in Settings.

Sign-in links use the address from when you made them. After you change it, make
new ones for people who haven’t signed in yet.

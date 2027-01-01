# Give Lab an address

After you install it, Lab opens only on the computer it runs on. To use it on
phones and other computers, give it an address that starts with `https`.

<!-- picture doors -->

| Way in          | Who can open it                                                  |
| --------------- | ---------------------------------------------------------------- |
| No address      | Only someone at the computer Lab runs on                         |
| Tailscale       | Only your own devices, and those of people you add               |
| Your own domain | Everyone can see the sign-in page. Only people you invite get in |

<!-- end -->

**Not sure?** Take Tailscale. It has a free plan for personal use, and there is
nothing to open on your router.

## Set it up

<!-- choose -->

### Tailscale

[Tailscale](https://tailscale.com) connects your devices privately. Install it
on the computer that runs Lab and on each phone or computer that should open it.
Then run:

```sh
tailscale serve --bg 3000
```

It prints an address such as `https://computer.example.ts.net`. The first time,
it may ask you to turn on HTTPS for your account. Tell Lab about the address:

```sh
cd ~/lab
./lab address https://computer.example.ts.net
```

### Your own domain

Put a web server that handles HTTPS in front of Lab. With
[Caddy](https://caddyserver.com), this is the whole configuration:

```text
lab.example.com {
  reverse_proxy 127.0.0.1:3000
}
```

Tell Lab about the address:

```sh
cd ~/lab
./lab address https://lab.example.com
```

## After that

1. Open the address on your phone and
   [add Lab to the home screen](../using/phone.md).
2. [Invite people](people.md).

`./lab address` on its own shows the address you have now. If you chose another
port than 3000 when you installed Lab, use that one.

<!-- fold -->

## If you change it later

Lab restarts when you set a new address, and works only at that one.

- Links to choose a password still have the old address. Make new ones for
  people who haven’t used theirs.
- Add Lab to the home screen again on each phone, and turn notifications back
  on.
- If people sign in with Google, or you set up Gmail or GitHub, change the
  redirect address there too.

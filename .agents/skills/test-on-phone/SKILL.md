---
name: test-on-phone
description: Try Lab on a simulated iPhone the way people use it, added to the home screen, with real taps, swipes, the keyboard and rotation. Use for any change to layout, gestures, sheets, menus, the message box, scrolling or the keyboard on a phone, for bugs reported from an iPhone, and when asked to dogfood or polish Lab on mobile.
---

# Test on a phone

A phone-width browser has no keyboard, no safe areas, no swipe back and no home
screen mode, and most phone bugs in Lab came from those. This drives a real iOS
Simulator instead, against a demo Lab with made-up data. It needs Xcode with an
iOS runtime, and the local Postgres from `just services`.

## Start

From your worktree, start a signed-in demo Lab and leave it running in the
background. It prints `ready at` and its address:

```sh
bun .agents/skills/record-demo/serve.ts seed.ts --port 4917
```

`seed.ts` has the same `replies` and `setup` as a `record-demo` script. Make one
chat much longer than the screen, since scrolling bugs only show there.

Then create a phone, with a name of your own, and add Lab to its home screen:

```sh
PHONE="bun .agents/skills/test-on-phone/phone.ts NAME"
$PHONE up
$PHONE install http://127.0.0.1:4917/
```

`up` takes a model, such as `up 'iPhone 17e'`. Try the smallest phone too when the
layout changes. Both can take a few minutes on a busy machine.

## Drive it

Positions are in points from the top left, 402 by 874 on the default phone. A
screenshot is 1100 pixels high, so multiply by 0.79 to get points.

| Command | |
| --- | --- |
| `tap 'New chat'`, `tap X Y` | tap a label or a position |
| `find 'New chat'` | print its left, top, width and height |
| `tree` | print everything on the screen, with positions |
| `type TEXT` | type into what has focus |
| `drag X Y X2 Y2 [SPEED] [HOLD]` | swipe, in points a second, holding for seconds at the end |
| `press X Y [SECONDS]`, `pinch SCALE` | hold, or zoom |
| `rotate landscape`, `rotate portrait` | turn the phone |
| `theme dark`, `textsize extra-extra-extra-large` | change the system settings. Lab picks up a new text size when you leave and come back |
| `shot FILE.png`, `record FILE.mp4 SECONDS` | look at it |
| `home`, `terminate`, `launch` | leave Lab, close it, open it from its icon |
| `simctl ACTION ...` | anything else `xcrun simctl` can do |

`APP=safari` or `APP=home` in front points `find`, `tap`, `tree` and `type` at
Safari, or at the home screen and its alerts.

A command exits with 1 when it found nothing, so check it. Some labels are in the
tree twice; `find LABEL 1` is the second one.

To see how Lab copes, `curl http://127.0.0.1:4917/__lab/offline`, then `online`.
Pages still open and every request fails. `restart` does what a deploy does.

## What to try

- Open the keyboard, type several lines, send, and close it. The message box stays
  above the keyboard and the last message stays in view.
- Scroll up a long chat while an answer is being written.
- Open and close every menu, sheet and dialog you touched, also by swiping, and let
  go halfway.
- Swipe from the left edge, go back, and open the same page again.
- Rotate with the keyboard open and closed.
- Leave Lab, come back, and close and launch it.
- Look at it in dark mode and with the largest text.

For anything that moves, use `record` and look at the frames. One screenshot
misses jumps:

```sh
ffmpeg -i swipe.mp4 -vf fps=10,scale=200:-1,tile=8x4 -frames:v 1 swipe.png
```

Repeat a bug on `origin/master` before you fix it, then make the same gesture on
your branch. A unit test for a phone layout has passed while the box didn't move at
all, so go by what the phone shows.

## Traps

- After `terminate` or a new build, use `launch`. An old copy left running answers
  `find` with what it used to show.
- Give each phone to one script at a time, and start one demo Lab at a time in a
  checkout, because two builds there stop each other.
- If the page stays blank, look at `uptime` first. On a very busy machine it can
  take minutes.
- The simulator can't judge vibration, the microphone, the camera, notifications or
  how smooth something feels. Say which of those you couldn't try, and give the user
  short steps for their own iPhone, starting with closing Lab fully.

## Known limits of iOS

These were looked into and can't be fixed in Lab:

- iOS puts "from Lab" on notifications itself.
- A home screen app forgets the microphone permission when it is closed.

## Finish

```sh
$PHONE down
```

This deletes the phone. Stop the demo Lab too, which drops its database.

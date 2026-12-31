---
name: explore-design
description: Explore how something in Lab should look and work, with several directions side by side on a design canvas, and recommend one before building it. Use when asked to design, redesign, prototype or mock up a screen, menu, flow or page, to make something nicer, or when a screen is called ugly, busy or overwhelming.
---

# Explore a design

Show, let the user pick, then build. Designs that were built without a mock were often
undone the same day, and a single design usually came back with a request for options.

## Understand it

1. Find out what the thing has to do, for whom, and every place it appears. A change to
   the message box also touches side chats, shared chats and the phone.
2. Look at today's version in real use, with `record-demo`'s `serve.ts`: empty, with a
   little and with far too much in it, at desktop and phone width.
3. Read the rules for color, type, motion and wording in `apps/web/src/foundations`, and why
   earlier versions were removed, in `git log` and the changelog.
4. Study how a few good apps handle it, before you draw. ChatGPT is the usual
   comparison. A link from the user is the choice, not one more example.

## Draw it

1. Write one short brief with the facts, and check it against the code.
2. Have about three agents each draw a different idea, not three versions of one. Use the
   same invented content, real amounts of it, and Lab's own colors, type and components.
3. Put them on one private Claude Design canvas beside today's version. If you have no
   design tool, make one HTML page.
4. Open every one and look at it, on desktop and phone, in light and dark. Never hand over
   something nobody has seen rendered.
5. Ask an agent who saw none of the earlier rounds: what is clear in three seconds, what
   could go, and what already exists in Lab that this could use instead?
6. Draw the winner again with what you learned.

## Hand it over

Give one recommendation and the reason, its weak spot, and what it takes to build. Ask
only what changes the build, as numbered questions that each have a suggested answer.
Say what is made up. For a page with words on it, offer a few headlines, and check every
claim against the code.

After “ship it”, build it with `start-work` and `deliver-work`, and list anything that
differs from the canvas. Put the smallest useful version in the first pull request.

## What people here like

- **Less.** Few words, controls and borders. Say each thing once. No counters,
  reassurance or second way to the same menu item. When a row on the phone is full, take
  something out.
- **Calm at a glance.** Details are one click away, not in a permanent panel. A long list
  shows a few and then “Show more”, with search.
- **Seamless.** Content sits on the page without a card or shell around it, sized to
  fit. Edges line up with the column.
- **Consistent.** The same component, words and motion as the nearest similar screen, on
  every surface that has it. Similar moves share one animation.
- **Smooth.** Nothing flickers, jumps or loads as a blank page.
- **Playful in small moments** that come from something real, such as the flask that
  dresses up for the month. Useful comes first.
- **Plain, whole words**, such as “Documentation”, and copy that is as short as it can be.
- No focus ring after a click or a tap, though Tab still shows one. The chosen item in a
  menu has a check and no background.

Settled, so don't propose them again: a native phone app, invites or notices sent by
email, and copying characters someone else owns.

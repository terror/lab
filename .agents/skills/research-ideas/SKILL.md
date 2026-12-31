---
name: research-ideas
description: Research what Lab should do next or which technology to use, and come back with a short ranked recommendation. Use when asked what’s next, for feature or improvement ideas, how other apps do something, whether a library or service is worth using, or for a deep dive before building something new.
---

# Research ideas

The result is a decision the user can make in a minute, not a pile of notes. Answer a
small question directly, without agents.

## Know Lab first

- Write down what Lab does today in that area, from the code. Ideas that already exist, or
  were turned down, cost trust. Look in your memory if you have one, the changelog and closed
  pull requests.
- Give everyone who researches the same limits: a household that trusts each other, self-
  hosting on one computer, a public repository, phones through the home screen, and few new
  dependencies.

## Look around

- Give each agent one question. Have one of them argue against the idea, and one act as
  somebody who has never seen Lab.
- Look at what people complain about in other apps, not only at what those apps say.
- For a library or service, check the license, the terms, the price, how alive it is and
  what the host needs, on the source's own pages. Several good ones fell at the terms.
- Try the last two candidates on real files or requests, and measure them where they will
  run. A stall of two seconds in Node was a fraction of that in a browser.
- Check the claim your choice depends on yourself.
- Ask before anything that costs money or slows the machine down for long, with the amount.

## Bring it back

- Lead with one recommendation. Then a ranked list, each with what a person gets, how much
  work it is and the catch.
- Number the steps so “do 1 to 3” is a full answer, and add a short “not now” list.
- Many ideas are easier to choose from as a page with a small picture of each one. For how
  one of them should look, go on with `explore-design`.
- If only the user can set something up, such as an account or DNS, say so before you build,
  with the exact link and clicks. Email invites were built and removed the same day over
  that.

For a new part of Lab, do this before you write any code. If the work will take
more than a day, save the plan and each decision to memory, or to a file the user picks, and
tick off the steps as they merge.

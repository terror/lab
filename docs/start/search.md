# Search the web

Lab can search in two ways: with Exa, a search service for assistants, or with
SearXNG, which you run yourself.

<!-- picture searches -->

|                | Exa                                           | SearXNG                                                   |
| -------------- | --------------------------------------------- | --------------------------------------------------------- |
| Who sees it    | Exa, which may use searches to improve itself | The search engines SearXNG asks, from your address        |
| What Lab gets  | Long extracts, so it can often answer at once | A line or two, so Lab opens a few pages before it answers |
| When it breaks | Rarely                                        | Now and then, when a search engine blocks it              |

<!-- end -->

**Not sure?** Take Exa without a key. You can change it later.

## Set it up

<!-- choose -->

### Exa without a key

In Settings, then Providers, add Exa without a key. There is nothing to fill in
or sign up for. Exa limits how many searches you get each day.

### Exa with a key

Make an account at [Exa](https://exa.ai), copy its key, and add Exa in Settings,
then Providers. A free account is enough for a household. Lab also uses the key
for pages it can’t open by itself.

### SearXNG

One command starts [SearXNG](https://docs.searxng.org) next to Lab and connects
it:

```sh
./lab searxng
```

It uses about 100 MB of memory, and only Lab can reach it. To stop using it, run
`./lab searxng off`.

## If you connect more than one

Lab uses one at a time: SearXNG if it’s connected, then Exa with a key, then Exa
without one. It never moves a search to another by itself. An Exa key still
helps with pages Lab can’t open, even when SearXNG does the searching.

## When a search fails

With SearXNG, Lab says which search engines didn’t answer. They usually come
back by themselves. If they don’t, [update Lab](../running/backups.md), which
brings the SearXNG that was tested with it. Search engines change often, so a
newer one may fix it.

<!-- fold -->

## Use a SearXNG you already run

SearXNG only answers Lab when its JSON format is on, which it isn’t at first.
Many of its search engines are also blocked or broken, so it’s best to keep the
ones that work. This `settings.yml` does both:

```yaml
use_default_settings:
  engines:
    keep_only: [duckduckgo, yahoo]

search:
  formats: [html, json]
  safe_search: 1

engines:
  - name: yahoo
    disabled: false
```

Then add SearXNG in Settings, Providers with its address, such as
`http://localhost:8080`.

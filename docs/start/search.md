# Search the web

Lab can search the web in three ways. Pick one in Settings, then Providers.

- **Exa without a key** is the quickest. There is nothing to sign up for, but
  Exa limits how many searches you get each day.
- **[Exa](https://exa.ai) with a key** gives the same results with more room. A
  free account is enough for a household.
- **[SearXNG](https://docs.searxng.org)** is a search page you run yourself. No
  single company handles your searches, but it needs a little care.

|                | Exa                                           | SearXNG                                                   |
| -------------- | --------------------------------------------- | --------------------------------------------------------- |
| Who sees it    | Exa, which may use searches to improve itself | The search engines SearXNG asks, from your address        |
| What Lab gets  | Long extracts, so it can often answer at once | A line or two, so Lab opens a few pages before it answers |
| When it breaks | Rarely                                        | Now and then, when a search engine blocks it              |

Lab uses one of them at a time: SearXNG if it’s connected, then Exa with a key,
then Exa without one. It never moves a search to another by itself. An Exa key
also helps with pages Lab can’t open, even when SearXNG does the searching.

## Set up SearXNG

One command starts SearXNG next to Lab and connects it:

```sh
./lab searxng
```

It uses about 100 MB of memory, and only Lab can reach it. To stop using it, run
`./lab searxng off`.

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

Then add SearXNG in Settings, Providers with its address. Lab runs in Docker, so
a SearXNG on the same computer is at `http://host.docker.internal:8080` rather
than `localhost`.

## When a search fails

Lab says which search engines didn’t answer. They usually come back within an
hour. If they don’t, update SearXNG by running `./lab searxng` again. Search
engines change often, and its fixes come out most weeks.

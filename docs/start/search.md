# Search the web

Lab can search the web in two ways. Pick one in Settings, then Providers.

|                | [Exa](https://exa.ai)                         | [SearXNG](https://docs.searxng.org)                       |
| -------------- | --------------------------------------------- | --------------------------------------------------------- |
| What it is     | A search service with an API key              | A search page you run, which asks other search engines    |
| Who sees it    | Exa                                           | The search engines SearXNG asks, from your address        |
| What Lab gets  | Long extracts, so it can often answer at once | A line or two, so Lab opens a few pages before it answers |
| When it breaks | Rarely                                        | Now and then, when a search engine blocks it              |

With both connected, Lab searches with SearXNG and asks Exa only for pages it
can’t open itself.

## Set up SearXNG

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

Then add SearXNG in Settings, Providers with the address it runs at, or from a
terminal:

```sh
./lab providers connect searxng
```

Lab runs in Docker, so a SearXNG on the same computer is at
`http://host.docker.internal:8080` rather than `localhost`.

## When a search fails

Lab says which search engines didn’t answer. They usually come back within an
hour. If they don’t, update SearXNG, because search engines change often and its
fixes come out most weeks.

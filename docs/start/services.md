# Connect other services

Lab can chat as soon as it has a model. Other things need a key from the service
that does them. Add keys in Settings, then Providers, or from a terminal:

```sh
./lab providers --all
./lab providers connect exa
```

| For                                                 | Connect                                                           |
| --------------------------------------------------- | ----------------------------------------------------------------- |
| Hosted models                                       | Any provider in the list, such as Anthropic, OpenAI or OpenRouter |
| Web search                                          | [Exa, with or without a key, or SearXNG](search.md)               |
| Maps and places                                     | [Geoapify](https://www.geoapify.com)                              |
| Pictures                                            | [Vercel AI Gateway](https://vercel.com/ai-gateway)                |
| Dictation                                           | [Parakeet next to Lab, or Vercel AI Gateway](dictation.md)        |
| A computer where Lab runs code and works with files | [One next to Lab, or Vercel Sandbox](computer.md)                 |

Lab hides what isn’t connected, so the model doesn’t try to use it.

Lab can read web pages without any of these. Send it a link and it opens the
page from your computer. Some pages refuse that, or only appear once their
scripts run. When Exa is connected, Lab asks it for those.

Keys are encrypted before Lab saves them. Everyone who uses your Lab shares
them, so you may want to [set limits](../running/people.md).

## What leaves your computer

Each service gets what it needs to do its part: a hosted model gets the chat,
Exa gets the search or the address of a page Lab couldn’t read, and so on. A
chat that uses a local model doesn’t move to a hosted one unless you say so.

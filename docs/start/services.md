# Connect other services

Lab can chat as soon as it has a model. For more, connect a service that does
it. Go to Settings, then Providers, and press Add provider.

<!-- picture shelf -->

| For                | Connect                                                                                       |
| ------------------ | --------------------------------------------------------------------------------------------- |
| Hosted models      | Any of dozens of companies, such as Anthropic, OpenAI, Google or OpenRouter                   |
| Your own models    | Local models, for [Ollama, LM Studio and llama.cpp](local-models.md)                          |
| Web search         | [Exa, with or without a key, or SearXNG](search.md)                                           |
| Maps and places    | [Geoapify](https://www.geoapify.com)                                                          |
| Pictures           | [Vercel AI Gateway](https://vercel.com/ai-gateway). The same key also gives you hosted models |
| Dictation          | [A speech server next to Lab](dictation.md), or nothing at all: most browsers can do it       |
| A computer for Lab | [One next to Lab, or Vercel Sandbox](computer.md)                                             |

<!-- end -->

You can also do it from a terminal. The first command lists everything there is:

```sh
./lab providers --all
./lab providers connect exa
```

Lab hides what isn’t connected, so a model doesn’t try to use it.

## Who pays

Everyone who uses your Lab shares your keys, so you pay for all of them. Each
person can spend $20 a month on them, unless you
[set another limit](../running/people.md#limits). Lab encrypts the keys before
it saves them.

## Choose what people can use

In Settings, then Workspace, choose the model new chats start with, which models
people may pick, and the one that makes pictures.

## What leaves your computer

Each service gets what it needs to do its part, and nothing more.

| Service             | What it gets                                   |
| ------------------- | ---------------------------------------------- |
| A hosted model      | The chat, with your instructions and memories  |
| Web search          | The words Lab searches for                     |
| Maps                | The places, and where you are if you share it  |
| Pictures            | The description, and pictures you want changed |
| A connected account | What Lab asks it to do                         |

A chat that uses a local model doesn’t move to a hosted one unless you say so.

<!-- fold -->

### Reading web pages

Lab can open a link without any of these. The page is opened from the computer
Lab runs on. Some pages refuse that, or only appear once their scripts run. With
an Exa key, Lab asks Exa for those. Exa without a key doesn’t do that.

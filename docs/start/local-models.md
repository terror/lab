# Use your own models

Lab works with any model server that speaks the OpenAI API. It knows Ollama, LM
Studio and llama.cpp best, and finds out by itself which models they have and
what those can do.

<!-- picture message -->

With a local model, your messages to it stay on your computer. Web search and
other services you connect still go over the internet.

<!-- end -->

## 1. Start your model server

Give the model room for at least 32,000 tokens. Lab doesn’t work with less, and
many servers start with only 4,096. Lab’s own instructions and tools take about
20,000 of them, so with 32,000 it reads long pages in short pieces and can’t
take long files. More room is better if your memory allows it.

<!-- picture room -->
<!-- choose -->

### Ollama

Get a model that can use tools:

```sh
ollama pull gemma4:26b-a4b-it-qat
```

Then raise the context length. In the Ollama app, it’s in Settings. Without the
app, set it when you start the server:

```sh
OLLAMA_CONTEXT_LENGTH=49152 ollama serve
```

### LM Studio

Load a model with a context length of 32,000 or more, then start the server from
the Developer tab.

### llama.cpp

```sh
llama-server -m model.gguf --jinja -c 49152
```

## 2. Connect it

In Lab, go to Settings, then Providers, and add Local models. If your server
runs on the same computer, Lab usually finds it and fills in the address. These
are the usual ones:

| Server    | Address                  |
| --------- | ------------------------ |
| Ollama    | `http://localhost:11434` |
| LM Studio | `http://localhost:1234`  |
| llama.cpp | `http://localhost:9931`  |

Older versions of llama.cpp use 8080 instead of 9931. For a server on another
computer, use that computer’s address.

With Ollama, Lab lists only the models that can use tools. You can do the same
from a terminal:

```sh
./lab providers connect local
```

<!-- fold -->

### On Linux

Docker can’t reach a server that only listens to its own computer. Make it
listen to others too, such as with `OLLAMA_HOST=0.0.0.0` for Ollama or
`--host 0.0.0.0` for llama.cpp. Anyone on your network can then use it, so block
the port in your firewall for everyone but Docker.

## 3. Test it

Press Test beside Local models in Settings, or run:

```sh
./lab models test local/gemma4:26b-a4b-it-qat
```

Lab checks that the model can use tools and tells you how long the first answer
in a chat takes.

| If it says                      | Do this                                                     |
| ------------------------------- | ----------------------------------------------------------- |
| Works with Lab                  | Nothing. Go on below                                        |
| Its context length is too low   | Raise it to 32,000 or more, as in step 1                    |
| It didn’t use a tool when asked | Pick another model. Most of Lab wouldn’t work with this one |
| Too slow for Lab here           | Pick a smaller model                                        |

Then make it the model for new chats:

```sh
./lab models default local/gemma4:26b-a4b-it-qat
```

## Which model to pick

We tried these with Lab on a Mac with an M2 Pro and 32 GB of memory:

<!-- picture times -->

| Model                   | First answer     | After that      | Notes                                  |
| ----------------------- | ---------------- | --------------- | -------------------------------------- |
| `gemma4:26b-a4b-it-qat` | About 50 seconds | 3 to 5 seconds  | Leaves little memory for other apps    |
| `qwen3.5:9b`            | About 70 seconds | 3 to 10 seconds | Smaller, and did well with Lab’s tools |

<!-- end -->
<!-- fold -->

### Why the first answer is slow

The first answer is slow because the model reads Lab’s instructions and tools.
The server remembers them after that, until it unloads the model. Lab asks
Ollama to keep it for an hour after your last message. To free the memory
sooner, run `ollama stop` with the model’s name. To keep it longer, start Ollama
with `OLLAMA_KEEP_ALIVE=24h`.

<!-- fold -->

### When a model says it did something but didn’t

Small models sometimes say they did something when they didn’t. For more
reliable answers, turn up Thinking in the message box’s model menu. Answers then
take longer.

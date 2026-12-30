# Use your own models

Lab works with any model server that speaks the OpenAI API. It knows Ollama, LM
Studio and llama.cpp best, and finds out by itself which models they have and
what those can do.

With a local model, your messages to it stay on your computer. Web search and
other services you connect still go over the internet.

## Start your model server

Give the model room for at least 32,000 tokens. Lab doesn’t work with less, and
many servers start with only 4,096.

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

## Connect it

In Lab, go to Settings, then Providers, and connect Local models. Lab runs in
Docker, where `localhost` means Docker itself, so use `host.docker.internal` for
a server on the same computer:

| Server    | Address                             |
| --------- | ----------------------------------- |
| Ollama    | `http://host.docker.internal:11434` |
| LM Studio | `http://host.docker.internal:1234`  |
| llama.cpp | `http://host.docker.internal:8080`  |

For a server on another computer, use that computer’s address.

You can do the same from a terminal:

```sh
./lab providers connect local
```

### On Linux

Docker can’t reach a server that only listens to its own computer. Make it
listen to others too, such as with `OLLAMA_HOST=0.0.0.0` for Ollama or
`--host 0.0.0.0` for llama.cpp. Anyone on your network can then use it, so block
the port in your firewall for everyone but Docker.

## Test it

Press Test beside Local models in Settings, or run:

```sh
./lab models test local/gemma4:26b-a4b-it-qat
```

Lab checks that the model can use tools and tells you how long the first answer
in a chat takes. Then make it the model for new chats:

```sh
./lab models default local/gemma4:26b-a4b-it-qat
```

## Which model to pick

We tried these with Lab on a Mac with an M2 Pro and 32 GB of memory:

| Model                   | First answer     | After that      | Notes                                  |
| ----------------------- | ---------------- | --------------- | -------------------------------------- |
| `gemma4:26b-a4b-it-qat` | About 50 seconds | 3 to 5 seconds  | Leaves little memory for other apps    |
| `qwen3.5:9b`            | About 70 seconds | 3 to 10 seconds | Smaller, and did well with Lab’s tools |

The first answer is slow because the model reads Lab’s instructions and tools.
The server remembers them after that.

Small models sometimes say they did something when they didn’t. Check now and
then, and keep thinking on for Gemma 4, which Lab does unless you turn it off.

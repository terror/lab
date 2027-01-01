# Dictate messages

Press the microphone in the message box, say what you want to write, and press
it again. In most browsers that works right away. What you can choose is who
turns your voice into text.

<!-- picture voice -->

| Turned into text by         | Who hears it                                                       |
| --------------------------- | ------------------------------------------------------------------ |
| Your browser                | Depends on the browser. This is what happens if you set up nothing |
| A speech server next to Lab | Nobody else. It stays on the computer Lab runs on                  |
| Vercel AI Gateway           | A hosted model, and only for Lab on an iPhone’s home screen        |

<!-- end -->

The microphone only works when the address of your Lab
[starts with https](../running/address.md), or on the computer Lab runs on. A
recording can be 5 minutes long.

## Keep it at home

One command sets up
[Parakeet](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) next to Lab, for
everyone who uses it:

```sh
./lab dictation
```

- It downloads about 800 MB, and uses up to 3 GB of memory while it works.
- It doesn’t need a graphics card. On a recent computer, ten seconds of speech
  take a second or two.
- It understands 25 European languages and works out which one you speak. It
  does best in the common ones, such as English, Spanish, German, French and
  Italian.
- The text appears when you stop, not while you speak.

To turn it off, run `./lab dictation off`.

<!-- fold -->

## What browsers do with your voice

- **Firefox** does it on your device.
- **Chrome** does too for the languages it can download, about 60 MB each. It
  gets yours the first time you dictate, and sends what you say to Google until
  it’s there, or if it has none for your language.
- **Edge and Safari** may send it to Microsoft or Apple.
- **Lab on an iPhone’s home screen** has no microphone button, unless you set up
  a speech server or connect [Vercel AI Gateway](https://vercel.com/ai-gateway).
  The gateway costs money, which counts toward each person’s limit.

<!-- fold -->

## Use another speech server

Any server that works like OpenAI’s transcription service will do, as long as it
accepts WebM and MP4 recordings. Use one for other languages, or to make use of
a graphics card. In Settings, then Providers, add **Speech server** with its
address, such as `http://localhost:5092`. If the server has several models, also
enter the name of the one to use.

Lab sends it half a second of silence to check that it works. Ollama and
Lemonade only accept WAV, so they can’t be used for this yet.

# Dictate messages

Press the microphone next to the message box and say what you want to write. To
have your own computer write it down, run:

```sh
./lab dictation
```

This downloads about 800 MB and sets up
[Parakeet](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) next to Lab. From
then on, every browser sends recordings to your Lab, and nothing goes to anyone
else. The text appears when you stop, not while you speak.

Parakeet understands 25 European languages and works out which one you speak. It
does best in the common ones, such as English, Spanish, German, French and
Italian. It doesn’t need a graphics card: on a recent computer, ten seconds of
speech take a second or two. It uses up to 3 GB of memory while it works, and
almost none a few minutes later.

The microphone only works when the address of your Lab
[starts with https](../running/address.md), or on the computer Lab runs on.

## Without it

- **Nothing connected:** your browser turns speech into text. Firefox does it on
  your device. Chrome does too for the languages it can download, about 60 MB
  each. It gets yours the first time you dictate, and sends what you say to
  Google until it’s there, or if it has none for your language. Edge and Safari
  may send it to Microsoft or Apple. Lab on an iPhone’s home screen has no
  microphone button.
- **[Vercel AI Gateway](https://vercel.com/ai-gateway) connected:** the same,
  except that Lab on an iPhone’s home screen sends recordings to a hosted model.

## Use another speech server

Any server that works like OpenAI’s transcription service will do, as long as it
accepts WebM and MP4 recordings. Use one for other languages, or to make use of
a graphics card. In Settings, then Providers, add **Speech server** with its
address, such as `http://localhost:5092`. If the server has several models, also
enter the name of the one to use.

Lab sends it half a second of silence to check that it works. Ollama and
Lemonade only accept WAV, so they can’t be used for this yet.

## Turn it off

```sh
./lab dictation off
```

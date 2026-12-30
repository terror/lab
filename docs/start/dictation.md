# Dictate messages

Press the microphone next to the message box and say what you want to write.
What turns your voice into text depends on what you connect:

- **Nothing:** your browser does it. Firefox does it on your device. Chrome,
  Edge and Safari may send what you say to Google, Microsoft or Apple. Lab on an
  iPhone’s home screen has no microphone button.
- **[Vercel AI Gateway](https://vercel.com/ai-gateway):** the same, except that
  Lab on an iPhone’s home screen sends recordings to a hosted model.
- **A speech server you run:** every browser sends recordings to your Lab, and
  nothing goes to anyone else. The text appears when you stop, not while you
  speak.

The microphone only works when the address of your Lab
[starts with https](../running/address.md), or on the computer Lab runs on.

## Use your own speech server

Any server that works like OpenAI’s transcription service will do, as long as it
accepts WebM and MP4 recordings. In Settings, then Providers, add **Speech
server** with its address, such as `http://localhost:5092`. If the server has
several models, also enter the name of the one to use.

Lab sends it half a second of silence to check that it works. Ollama and
Lemonade only accept WAV, so they can’t be used for this yet.

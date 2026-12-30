# Coding agents

Coding agents such as Claude Code and Codex can look at your Lab chats, find
what went wrong in them and start chats of their own.

Lab gives you the exact command for your agent in Settings, then Profile. It
adds Lab as an MCP server at your address followed by `/api/mcp`. For Claude
Code, that is:

```sh
claude mcp add --scope user --transport http lab https://lab.example.com/api/mcp
claude mcp login lab
```

Your browser opens to ask whether the agent may connect. At first it can only
look. To let it start chats too, turn on "Can also make changes" for it in
Settings.

Chats an agent starts stay out of your list of chats and out of Lab’s memory,
unless you pin one or put it in a project.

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

Once that is on, "Full control" goes further. The agent can then use Lab the way
you do with the `lab` command, to manage your chats, projects, memories, skills,
scheduled tasks, Trash, apps, connectors and settings, and to find your files.
Lab doesn’t ask you before each change, so turn it on only for an agent you
trust with all of it. It’s off until you do.

Chats you share with other people stay out of the chats an agent can list and
read. With full control it can still rename, pin, move or delete the ones you
own.

With full control an agent can pause, resume, rename, run and delete your
scheduled tasks, and choose whether they tell you only about changes. It can’t
change a task’s prompt, its times or the computer it uses.

An agent sees the names of your apps and files, including ones in shared chats.
It can turn off or delete a connector, but only you can add one or turn it back
on, choose which websites Lab’s computer may reach, let Lab look at your other
chats, change your budget or manage who uses Lab.

Lab follows what is in your memories, skills and project instructions, in chats
and in scheduled tasks, so an agent with full control can shape what Lab does
later by changing them.

Chats an agent starts stay out of your list of chats and out of Lab’s memory,
unless you pin one or put it in a project.

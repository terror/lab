# Coding agents

Coding agents such as Claude Code and Codex can look at your Lab chats, find
what went wrong in them, start chats of their own and use the rest of Lab for
you.

Lab gives you the exact command for your agent in Settings, then Profile. It
adds Lab as an MCP server at your address followed by `/api/mcp`. For Claude
Code, that is:

```sh
claude mcp add --scope user --transport http lab https://lab.example.com/api/mcp
claude mcp login lab
```

Your browser opens to ask whether the agent may connect. From then on it can use
Lab the way you do with the `lab` command, to manage your chats, projects,
memories, skills, scheduled tasks, Trash, apps, connectors and settings, and to
find your files. Lab tells the agent to ask you before it deletes something,
runs or resumes a task, or changes a project’s instructions, but can’t make it.
Connect only an agent you trust with all of it. You can disconnect it in
Settings, under Profile.

Chats it starts are at your cost. Approvals in them stay with you.

Chats you share with other people stay out of the chats an agent can list and
read. It can still rename, pin, move or delete the ones you own.

An agent can pause, resume, rename, run and delete your scheduled tasks, and
choose whether they tell you only about changes. It can’t change a task’s
prompt, its times or the computer it uses.

An agent sees the names of your apps and files, including ones in shared chats.
Outside shared chats, it can also bring back an earlier version of a document.

It can turn off or delete a connector, or stop Lab from using one of its tools.
Only you can add one, turn it back on or let Lab use more of its tools. Only you
can share chats and apps, choose which websites Lab’s computer may reach, let
Lab look at your other chats, change your budget or manage who uses Lab.

Lab follows what is in your memories, skills and project instructions, in chats
and in scheduled tasks, so an agent can shape what Lab does later by changing
them.

Chats an agent starts stay out of your list of chats and out of Lab’s memory,
unless you pin one or put it in a project.

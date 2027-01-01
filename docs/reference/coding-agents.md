# Coding agents

Connect Claude Code, Codex or another coding agent to Lab. It can then look at
your chats, find what went wrong in them, start chats of its own and manage the
rest of Lab for you.

## Connect one

1. In Settings, then Profile, open Advanced and turn on Developer mode.
2. Under Coding agents, pick your agent. Lab shows the exact command for it.
3. Run it. Your browser opens and asks whether the agent may connect.

There are steps for Claude Code, Codex, Cursor, VS Code, Gemini CLI, Copilot
CLI, OpenCode, Amp and Grok Build. Any other agent that takes an MCP server
works too, at your address followed by `/api/mcp`. For Claude Code, it looks
like this:

```sh
claude mcp add --scope user --transport http lab https://lab.example.com/api/mcp
claude mcp login lab
```

You can disconnect an agent in the same place.

## What it can do

**Connect only an agent you trust with all of this.** Lab tells it to ask you
before it deletes something, creates or runs a task, or changes a project’s
instructions, but can’t make it.

| With                          | An agent can                                                     | Only you can                                                 |
| ----------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------ |
| Chats                         | List, read, start, rename, pin, move and delete yours            | Share them, and approve what Lab asks                        |
| Shared chats                  | Rename, pin, move and delete the ones you own                    | Read them                                                    |
| Apps and files                | See their names, and bring back an earlier version of a document | Share them                                                   |
| Scheduled tasks               | Create, run, pause, resume, rename and delete them               | Change what one does and when, or the computer it uses       |
| Connectors                    | Turn one off, delete it, or block one of its tools               | Add one, turn it on, or allow more                           |
| Memories, skills and projects | Read, add, change and delete them                                | Let Lab look at your other chats                             |
| Settings                      | Change how Lab looks, and stop or reset Lab’s computer           | Choose websites it may reach, your budget, models and people |
| The Trash                     | Restore, delete forever and empty it                             |                                                              |

Lab follows your memories, skills and instructions in every chat, so an agent
that changes them changes what Lab does later.

## Chats it starts

They’re at your cost. They stay out of your list of chats and out of Lab’s
memory, unless you pin one or put it in a project.

## Tasks it schedules

They run at your cost, with the same limits as the chats it starts, even after
you edit the task or disconnect the agent. Lab tells you what each run finds.

**Scheduled** shows which agent made a task, and you can pause or delete it
there.

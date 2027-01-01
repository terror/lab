# Command line

The `lab` command is in the folder where you installed Lab. Run it on its own to
see everything it can do.

```sh
cd ~/lab
./lab
```

Add `--help` to a command to see what it takes. Commands about chats, projects,
memory, skills and scheduled tasks act as the admin. If yours doesn’t have a
command from this page, [update](../running/backups.md) Lab.

<!-- commands Run Lab -->

## From another computer

The command also works on a computer that doesn’t run Lab. This puts it in
`~/.local/bin` and signs you in, with the address you open Lab at:

```sh
curl -fsSL https://raw.githubusercontent.com/terror/lab/master/install.sh |
  sh -s https://lab.example.com
```

It prints a link. Open it in a browser where you’re signed in to Lab, and paste
the code it shows you back into the terminal. The browser can be on another
computer, so this works over SSH too.

```sh
lab ask "What should we cook tonight?"
```

There you act as yourself, so commands about people and models need the admin.
Commands that start, back up or change the computer Lab runs on only work there.

| Command           | What it does                                            |
| ----------------- | ------------------------------------------------------- |
| `sign-in ADDRESS` | Sign in, or switch to another Lab                       |
| `sign-out`        | Sign out on this computer                               |
| `update`          | Update the command on this computer, but not Lab itself |

You stay signed in as long as you use it at least once a week.

When Lab gets a new command, you can use it there right away. Only a command
that works in a new way needs `lab update` first.

## Run Lab

| Command       | What it does                                                        |
| ------------- | ------------------------------------------------------------------- |
| `start`       | Start Lab                                                           |
| `stop`        | Stop Lab                                                            |
| `restart`     | Stop Lab and start it again                                         |
| `update`      | Update to the latest version. `update 0.12.0` moves to another one  |
| `address URL` | See the address people open Lab at, or change it                    |
| `logs`        | Show what Lab is doing                                              |
| `uninstall`   | Delete Lab, but keep your backups. `--no-backup` skips the last one |

## Check on it

| Command                   | What it does                                                        |
| ------------------------- | ------------------------------------------------------------------- |
| `status`                  | See the version, address, default model, people and last backup     |
| `doctor`                  | Check that everything works, and how to fix what doesn’t            |
| `usage`                   | See what your chats used in the last 30 days. `--days 7` for a week |
| `usage budget`            | See what you spent this month, and your budget                      |
| `usage set-budget AMOUNT` | Set how many dollars you want to spend a month                      |
| `usage remove-budget`     | Remove your budget                                                  |

## Back up

| Command          | What it does                      |
| ---------------- | --------------------------------- |
| `backup`         | Back up Lab now                   |
| `backups`        | See your backups, the newest last |
| `restore BACKUP` | Go back to a backup               |

## Add to it

| Command     | What it does                                                       |
| ----------- | ------------------------------------------------------------------ |
| `computer`  | [Give Lab a computer](../start/computer.md). `off` to stop         |
| `dictation` | [Write down what people say](../start/dictation.md). `off` to stop |
| `searxng`   | Search the web with your own SearXNG. `off` to stop                |

## Ask

```sh
./lab ask "What should we cook tonight?"
```

The answer appears as Lab writes it, followed by a link to the chat. To carry
on, pass the number at the end of the link:

```sh
./lab ask --chat 12 "Something without fish"
```

End with `-` to add what you pipe in:

```sh
cat notes.txt | ./lab ask "Summarize this" -
```

| Command                     | What it does                                            |
| --------------------------- | ------------------------------------------------------- |
| `ask MESSAGE`               | Ask Lab something. `--model` picks the model            |
| `chats`                     | See your latest chats. `--limit 50` for more            |
| `chats read CHAT`           | Read a chat                                             |
| `chats question CHAT`       | See what Lab asks you in a chat                         |
| `chats answer CHAT ANSWER`  | Answer it. Approvals need the app                       |
| `chats rename CHAT TITLE`   | Rename a chat                                           |
| `chats delete CHAT`         | Move a chat to the trash                                |
| `chats restore CHAT`        | Take a chat out of the Trash                            |
| `chats purge CHAT`          | Delete a chat in the Trash forever                      |
| `chats pin CHAT`            | Pin a chat. `chats unpin` undoes it                     |
| `chats move CHAT PROJECT`   | Move a chat into a project                              |
| `chats take-out CHAT`       | Take a chat out of its project                          |
| `chats stop CHAT`           | Stop Lab while it answers                               |
| `chats retry CHAT`          | Try again after an answer failed                        |
| `chats compact CHAT`        | Sum up a long chat, so Lab has less to read             |
| `chats shared`              | See the chats you share with others                     |
| `chats share CHAT PERSON`   | Share a chat with someone who uses this Lab             |
| `chats unshare CHAT PERSON` | Remove someone from a chat you share                    |
| `chats leave CHAT`          | Leave a chat someone shared with you                    |
| `chats fork CHAT`           | Copy a chat into a new one, to go another way from here |
| `chats model CHAT MODEL`    | Choose the model a chat uses                            |
| `chats think CHAT LEVEL`    | Choose how much Lab thinks in a chat                    |
| `search WORDS`              | Search your chats                                       |
| `trash`                     | See what’s in your Trash                                |
| `trash empty`               | Delete everything in it forever                         |

## Projects

| Command                                  | What it does                              |
| ---------------------------------------- | ----------------------------------------- |
| `projects`                               | See your projects                         |
| `projects create NAME`                   | Create one                                |
| `projects rename PROJECT NAME`           | Rename one                                |
| `projects instruct PROJECT INSTRUCTIONS` | Set what Lab should know in its chats     |
| `projects files PROJECT`                 | See its files                             |
| `projects add-file PROJECT NAME TEXT`    | Add a file with some text                 |
| `projects delete-file PROJECT FILE`      | Delete one of its files                   |
| `projects delete PROJECT`                | Move one and its chats to the Trash       |
| `projects restore PROJECT`               | Take one out of the Trash, with its chats |
| `projects purge PROJECT`                 | Delete one in the Trash forever           |

## Apps and files

| Command                              | What it does                                              |
| ------------------------------------ | --------------------------------------------------------- |
| `apps`                               | See the apps you can open                                 |
| `apps rename CHAT APP TITLE`         | Rename one                                                |
| `apps add-home CHAT APP`             | Add one to your home screen. `remove-home` takes it off   |
| `apps versions CHAT APP`             | See its earlier versions                                  |
| `apps go-back CHAT APP VERSION`      | Go back to an earlier version                             |
| `apps copy CHAT APP`                 | Copy one into a new chat of yours                         |
| `apps people CHAT APP`               | See who you share one with, without its chat              |
| `apps share CHAT APP PERSON`         | Share one without its chat. `unshare` stops               |
| `apps move CHAT APP PROJECT`         | Put one in a project. `take-out` takes it out             |
| `apps leave CHAT APP`                | Leave one someone shared with you                         |
| `apps delete CHAT APP`               | Delete one, with everything saved in it                   |
| `library`                            | See the latest files and pictures in your chats           |
| `library search WORDS`               | Find one by its name                                      |
| `documents CHAT`                     | See the Word, Excel and PowerPoint files edited in a chat |
| `documents versions DOCUMENT`        | See earlier versions of one                               |
| `documents go-back DOCUMENT VERSION` | Go back to an earlier version                             |

## Connectors

| Command                            | What it does                                                          |
| ---------------------------------- | --------------------------------------------------------------------- |
| `connectors`                       | See the services Lab is connected to                                  |
| `connectors services`              | See services Lab knows how to connect to                              |
| `connectors add NAME URL`          | Connect to one. If it needs you to sign in, do that in Settings       |
| `connectors rename CONNECTOR NAME` | Rename one                                                            |
| `connectors turn-off CONNECTOR`    | Stop using one for now. `turn-on` undoes it                           |
| `connectors tools CONNECTOR`       | See what Lab can do with one                                          |
| `connectors allow CONNECTOR TOOL`  | Let Lab use a tool without asking. `ask` has it ask, `block` stops it |
| `connectors reconnect CONNECTOR`   | Try to connect to one again                                           |
| `connectors delete CONNECTOR`      | Disconnect from one                                                   |

## What Lab knows

| Command                                       | What it does                                                         |
| --------------------------------------------- | -------------------------------------------------------------------- |
| `memory`                                      | See what Lab remembers about you                                     |
| `memory add TEXT`                             | Have Lab remember something                                          |
| `memory edit MEMORY TEXT`                     | Change what a memory says                                            |
| `memory forget MEMORY`                        | Have Lab forget something                                            |
| `memory keep-merged`                          | Keep the memories Lab merged. `undo-merged` brings the old ones back |
| `memory instruct INSTRUCTIONS`                | Set what Lab should know in every chat                               |
| `memory clear-instructions`                   | Clear that                                                           |
| `memory use-chats`                            | Let Lab look at your other chats. `ignore-chats` stops it            |
| `skills`                                      | See your skills                                                      |
| `skills create NAME DESCRIPTION INSTRUCTIONS` | Teach Lab a skill                                                    |
| `skills delete SKILL`                         | Delete a skill                                                       |
| `skills edit SKILL INSTRUCTIONS`              | Change what a skill says                                             |
| `skills describe SKILL DESCRIPTION`           | Change when Lab uses a skill                                         |
| `skills rename SKILL NAME`                    | Rename a skill                                                       |

Lab asks before it deletes something for good. Add `--yes` to not be asked.

## Scheduled tasks

| Command                              | What it does                              |
| ------------------------------------ | ----------------------------------------- |
| `schedules`                          | See your scheduled tasks                  |
| `schedules create TITLE WHEN PROMPT` | Schedule something for Lab to do          |
| `schedules run TASK`                 | Run one now                               |
| `schedules pause TASK`               | Pause one                                 |
| `schedules resume TASK`              | Resume one                                |
| `schedules rename TASK TITLE`        | Rename one                                |
| `schedules delete TASK`              | Delete one. `--yes` to not be asked first |
| `schedules runs TASK`                | See what one did lately                   |

## People

| Command                     | What it does                                                          |
| --------------------------- | --------------------------------------------------------------------- |
| `people`                    | See who uses Lab                                                      |
| `people invite EMAIL`       | Invite someone                                                        |
| `people link EMAIL`         | Get a link to set a password, yours without an email                  |
| `people limit EMAIL AMOUNT` | Set how many dollars someone can spend a month                        |
| `people suspend EMAIL`      | Pause someone’s access                                                |
| `people remove EMAIL`       | Remove someone, or cancel their invite. `--yes` to not be asked first |
| `people restore EMAIL`      | Give someone their access back                                        |
| `people purge EMAIL`        | Delete someone you removed now, with all their chats                  |

## Settings

| Command                      | What it does                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| `settings`                   | See your settings                                                                                         |
| `settings name NAME`         | Change your name                                                                                          |
| `settings theme THEME`       | `system`, `light` or `dark`                                                                               |
| `settings font FONT`         | `inter`, `system`, `serif`, `rounded`, `mono` or a font on your device. `code-font` sets the one for code |
| `settings font-size SIZE`    | From 12 to 24                                                                                             |
| `settings show-line-numbers` | Number the lines in code. `hide-line-numbers` undoes it                                                   |
| `settings sort-chats ORDER`  | By `activity`, `created` or `title`                                                                       |
| `settings follow-up CHOICE`  | `steer` has a message change the current answer, and `queue` sends it after                               |
| `settings computer`          | See Lab’s computer and what it may reach                                                                  |
| `settings network CHOICE`    | Which websites Lab’s computer can reach: `ask`, `any` or `none`                                           |
| `settings stop-computer`     | Stop Lab’s computer until it needs it again                                                               |
| `settings reset-computer`    | Start over with a fresh one                                                                               |

## Models

| Command                         | What it does                                                               |
| ------------------------------- | -------------------------------------------------------------------------- |
| `models`                        | See the models people can use                                              |
| `models default MODEL`          | Choose the model new chats use                                             |
| `models all`                    | See every model and whether people may use it                              |
| `models block MODEL`            | Stop people from using a model, or ones connected later. `allow` lets them |
| `models allow-all`              | Let people use every model, also ones added later                          |
| `models images`                 | See the models that can make pictures                                      |
| `models use-for-images MODEL`   | Choose the model that makes pictures                                       |
| `models test MODEL`             | Check that a local model works with Lab, and how fast                      |
| `providers`                     | See what’s connected. `--all` for everything that can be                   |
| `providers connect PROVIDER`    | Connect a provider                                                         |
| `providers disconnect PROVIDER` | Disconnect a provider and forget its key                                   |

`providers connect` asks for the key, so it doesn’t end up in your terminal’s
history.

## Your own scripts

| Command | What it does                                                                   |
| ------- | ------------------------------------------------------------------------------ |
| `sdk`   | Get a TypeScript file for using Lab in your own scripts. [See how](scripts.md) |

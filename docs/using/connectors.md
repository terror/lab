# Connect your accounts

Lab can read your mail, add to your calendar or tick off a task, once you
connect the account. Go to Settings, then Connectors, and press Add connector.

The accounts you connect are only for you. Nobody else’s chats can use them, and
neither can a shared chat.

## What you can connect

| For                  | Services                                    |
| -------------------- | ------------------------------------------- |
| Mail and calendar    | Gmail, Google Calendar                      |
| Files and documents  | Google Drive, Docs, Sheets and Slides       |
| Tasks and notes      | Google Tasks, Todoist, Notion               |
| Work                 | Linear, Airtable, GitHub                    |
| Websites and servers | Vercel, Cloudflare, Railway, Render, Sentry |

Google and GitHub appear only after the admin
[has set them up](../reference/settings-file.md#services-that-need-your-own-app).

If yours isn’t in the list, use Add by URL. It takes the address of any MCP
server, which many services now have.

## Decide what it may do

Lab asks before it uses anything, even to read. When you’re tired of the same
question, press Always approve, or open the connector in Settings and choose for
each tool:

| Choice         | What happens                                         |
| -------------- | ---------------------------------------------------- |
| Ask first      | You approve each time. This is how all of them start |
| Without asking | Lab goes ahead                                       |
| Off            | Lab can’t use it                                     |

It’s best to keep Ask first for what changes or sends something. Mail and web
pages can contain text that tries to talk Lab into things.

## Turn it off

The switch beside a connector stops it for now. Delete in its menu disconnects
it and forgets its sign-in.

<!-- fold -->

## When it stops working

Sign-ins run out. Lab renews them when the service lets it. When it can’t, the
connector disappears from your chats, and Settings says “Sign in to use this
connector”. Press Sign in there.

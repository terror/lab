---
name: add-connector
description: Add a service to Lab’s connectors, or fix one that won’t sign in, stay signed in or show its tools. Use for connecting services such as Gmail, GitHub or Render through MCP, and for connectors that keep asking people to sign in again.
---

# Add a connector

A connector is a remote MCP server that people sign in to. The list is in
`packages/protocol/src/connectors.ts`, and signing in is in `apps/server/src/connectors`.

## Find out how it signs people in

| It has | Use |
| --- | --- |
| Automatic registration of apps | `access: 'open'`. Nothing to set up |
| Sign-in, but only for registered apps | `access: 'client'`, with an ID and secret in `apps/server/src/env.ts` and `services.ts`, and in `docs/reference/settings-file.md`, which nothing checks |
| API keys only | `access: 'key'`, with the page where people make one |

Also find out how long a sign-in lasts and whether it can be renewed. Lab asks for
`offline_access` by itself when the service offers it, and other services may need their
own parameter in `services.ts`. Read the terms: some services ban accounts that agents
use.

Some servers, Gmail's among them, list their tools to anyone. “Connected” proves nothing
there, only a real request does.

## Set it up with the user

Do what you can, and give exact links and clicks for the rest.

- **GitHub:** Lab uses an OAuth app. Make a page with its form filled in, using the final
  name.
- **Google:** use the existing project with a separate web client for agents, and add
  `/api/connectors/callback` on both the live and the local address. Fill in the homepage,
  privacy and terms pages before you publish the app, or others are refused with a 403. It can take five minutes to work.
- Never print a secret or list Railway's variables. Set each one by name with
  `railway variable set KEY --stdin --skip-deploys`, from a file outside the repository.

## Prove it

Before it merges, run a local Lab on a fixed port, so the redirect address matches, with a
database that survives a restart. A `record-demo` server drops its own. Then:

1. Sign in, make one real request that needs the account, and see its result in a chat.
2. Renew the sign-in once. The saved one is encrypted, so replace its `access_token` with a
   wrong value in a script that uses `openSecret` and `sealSecret`, and make a request.
3. Restart Lab, and make another request.
4. Refuse the sign-in, and take the service away halfway. The connector has to say so and
   work again afterwards.

After the deploy, ask the user to connect on the live Lab, and look again more than an hour
later. A fix for this was tested against a stand-in only, and people were asked to sign in
again the next day.

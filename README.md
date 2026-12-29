# Hello World Slack Bot

A Slack bot built with Bolt for JavaScript in TypeScript, using Socket Mode.

## What it does
- `@Hello World Bot hi` replies "Hello, <your name>!"
- `/hello` sends a greeting visible only to you

## Task checklist
- [x] Free test workspace created with my own email
- [x] `#bot-test` channel added
- [x] Slack app created in the test workspace
- [x] Socket Mode turned on
- [x] Bot scopes: `chat:write`, `app_mentions:read`, `commands`
- [x] Built with Slack Bolt for JavaScript, in TypeScript
- [x] Tokens kept in `.env`
- [x] `@Hello World Bot hi` replies in `#bot-test`
- [x] `/hello` gets a reply
- [x] Code on GitHub with README and no tokens
- [x] Screenshot and repo link sent

## Setup
1. Create a Slack app and turn on Socket Mode.
2. Add bot scopes: `chat:write`, `app_mentions:read`, `commands`.
3. Subscribe to the `app_mention` bot event.
4. Create the `/hello` slash command.
5. Create an app-level token with `connections:write`.
6. Install the app and invite the bot to a channel.
7. Create a `.env` file:

```
SLACK_BOT_TOKEN=your-bot-token
SLACK_APP_TOKEN=your-app-token
```

## Run
```
npm install
npx tsc && npx tsx app.ts
```

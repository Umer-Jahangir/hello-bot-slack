# Hello World Slack Bot

A Slack bot built with Bolt for JavaScript in TypeScript, using Socket Mode. It reads dummy HR data from a local ERPNext + Frappe HR setup.

## Commands

| Command | What it does |
| --- | --- |
| `@Hello World Bot hi` | Replies "Hello, <your name>!" |
| `/hello` | Sends a greeting visible only to you |
| `@Hello World Bot employees` | Lists employees from ERPNext |
| `/attendance <ID or name>` | Shows this month's present, late, absent, leave, half day and work from home counts (visible only to you) |
| `/missing-checkins` | Posts working days with no attendance to `#bot-test` |

A "missing check-in" is a working day (up to yesterday, from the joining date) with no submitted Attendance record. Holidays and approved leave are skipped. Employee Checkin logs are not read.

## Project files

- `app.ts`: bot setup, greetings and employee list
- `commands.ts`: `/attendance` and `/missing-checkins` handlers
- `attendance.ts`: fetches ERPNext data and calculates attendance

## Setup

### Slack

1. Create a Slack app and turn on Socket Mode.
2. Add bot scopes: `chat:write`, `app_mentions:read`, `commands`.
3. Subscribe to the `app_mention` bot event.
4. Create the slash commands `/hello`, `/attendance` and `/missing-checkins`.
5. Create an app-level token with `connections:write`.
6. Install the app and invite the bot to `#bot-test`.

### ERPNext (local, dummy data only)

1. Run ERPNext with Frappe HR.
2. Add active employees with joining dates.
3. Add and submit Attendance records and Leave Applications.
4. Add a Holiday List (including weekends) and submit a Holiday List Assignment for the company or each employee.
5. Generate an API key and secret.

### Environment

Create a `.env` file. Never commit it.

```
SLACK_BOT_TOKEN=your-bot-token
SLACK_APP_TOKEN=your-app-token
ERP_URL=http://hrms.localhost:8000
ERP_API_KEY=your-api-key
ERP_API_SECRET=your-api-secret
```

## Run

```
npm install
npx tsc && npx tsx app.ts
```

## Limitations

- A half-day leave application excuses the whole day from the missing check.
- If an employee's holiday list changes mid-month, only the latest assignment is used.
- Dates are calculated in Pakistan time (Asia/Karachi).
- No access control: anyone in the workspace can look up anyone.
import "dotenv/config";
import { App } from "@slack/bolt";

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  appToken: process.env.SLACK_APP_TOKEN,
  socketMode: true,
});

app.event("app_mention", async ({ event, say }) => {
  await say(`Hello, <@${event.user}>!`);
});

app.command("/hello", async ({ command, ack, respond }) => {
  await ack();
  await respond(`Hello from /hello, <@${command.user_id}>!`);
});

(async () => {
  await app.start();
  console.log("Bot running");
})();

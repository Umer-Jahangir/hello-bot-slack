import "dotenv/config";
import { App } from "@slack/bolt";
import { registerCommands } from "./commands";
import { registerCorrection } from "./correction";
import { registerHR } from "./hr";

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  appToken: process.env.SLACK_APP_TOKEN,
  socketMode: true,
});

registerCommands(app);
registerCorrection(app);
registerHR(app);
type Employee = { name: string; employee_name: string };

async function getEmployees(): Promise<Employee[]> {
  const { ERP_URL, ERP_API_KEY, ERP_API_SECRET } = process.env;
  const query = new URLSearchParams({
    fields: JSON.stringify(["name", "employee_name"]),
    order_by: "name asc",
    limit_page_length: "0",
  });
  const res = await fetch(`${ERP_URL}/api/resource/Employee?${query}`, {
    headers: { Authorization: `token ${ERP_API_KEY}:${ERP_API_SECRET}` },
  });
  if (!res.ok) throw new Error(`ERPNext returned ${res.status}`);
  const body = (await res.json()) as { data: Employee[] };
  return body.data;
}

app.event("app_mention", async ({ event, say }) => {
  const thread_ts = event.thread_ts ?? event.ts;

  if (!/\bemployees\b/i.test(event.text)) {
    await say({ text: `Hello, <@${event.user}>!`, thread_ts });
    return;
  }

  try {
    const employees = await getEmployees();
    const list = employees.map((e) => `• ${e.name}: ${e.employee_name}`).join("\n");
    await say({ text: list || "No employees found", thread_ts });
  } catch (error) {
    console.error(error);
    await say({ text: "Could not read from ERPNext. Check the bot terminal.", thread_ts });
  }
});

app.command("/hello", async ({ ack, respond }) => {
  await ack();
  await respond("Yes, how may I help you?");
});

(async () => {
  await app.start();
  console.log("Bot running");
})();

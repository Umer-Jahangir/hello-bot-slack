import type { App } from "@slack/bolt";
import { monthSummaries, type Summary } from "./attendance";

type Client = App["client"];

const isHR = (userId: string) =>
  (process.env.HR_USER_IDS ?? "").split(",").map((id) => id.trim()).includes(userId);

const dm = (client: Client, channel: string, text: string) => client.chat.postMessage({ channel, text });

// Identity comes from Slack, never from what the user types.
async function ownRecord(client: Client, userId: string, all: Summary[]) {
  const { user } = await client.users.info({ user: userId });
  const email = user?.profile?.email?.toLowerCase();
  const matches = email ? all.filter((s) => s.email?.toLowerCase() === email) : [];
  return matches.length === 1 ? matches[0] : undefined; // two matches is a data error
}

const NOT_LINKED = "No single employee record is linked to your Slack email. Please contact HR.";

const format = (s: Summary) =>
  [
    `*${s.name}* (${s.id}), this month`,
    `Present: ${s.present} (late: ${s.late})`,
    `Absent: ${s.absent}`,
    `On leave: ${s.onLeave}`,
    `Half day: ${s.halfDay} | Work from home: ${s.workFromHome}`,
  ].join("\n");

const missingText = (s: Summary) =>
  s.missing.length
    ? `Hi ${s.name}, you have no attendance recorded for: ${s.missing.join(", ")}. Please contact HR if this is wrong.`
    : `Hi ${s.name}, you have no missing check-ins this month.`;

async function sendToEveryone(client: Client, all: Summary[], channel: string) {
  const flagged = all.filter((s) => s.missing.length > 0);
  let sent = 0;
  const failed: string[] = [];

  for (const s of flagged) {
    try {
      if (!s.email) throw new Error("no company email");
      const { user } = await client.users.lookupByEmail({ email: s.email });
      await dm(client, user!.id!, missingText(s));
      sent++;
    } catch (error) {
      console.error(`DM failed for ${s.id}:`, (error as Error).message);
      failed.push(`${s.name} (${s.id})`);
    }
  }

  const days = flagged.reduce((total, s) => total + s.missing.length, 0);
  const summary = [
    "*Missing check-ins this month (up to yesterday)*",
    `Employees: ${flagged.length} | Missing days: ${days} | DMs sent: ${sent}`,
  ];
  if (failed.length) summary.push(`Not delivered, follow up manually: ${failed.join(", ")}`);
  await dm(client, channel, summary.join("\n"));
}

export function registerCommands(app: App) {
  app.command("/attendance", async ({ command, ack, respond, client }) => {
    await ack();
    const query = command.text.trim().toLowerCase();
    if (query && !isHR(command.user_id)) {
      await respond("You can only see your own attendance. Type /attendance with nothing after it.");
      return;
    }
    try {
      const all = await monthSummaries();
      let record: Summary | undefined;

      if (!query) {
        record = await ownRecord(client, command.user_id, all);
        if (!record) return void (await respond(NOT_LINKED));
      } else {
        const byId = all.filter((s) => s.id.toLowerCase() === query);
        const matches = byId.length ? byId : all.filter((s) => s.name.toLowerCase().includes(query));
        if (matches.length !== 1) {
          await respond(
            matches.length
              ? `Several matches, use the ID:\n${matches.map((s) => `• ${s.id}: ${s.name}`).join("\n")}`
              : `No active employee matches "${command.text}"`,
          );
          return;
        }
        record = matches[0];
      }

      await dm(client, command.user_id, format(record));
      await respond("Sent to your DM.");
    } catch (error) {
      console.error(error);
      await respond("Could not get attendance. Check the bot terminal.");
    }
  });

  app.command("/missing-checkins", async ({ command, ack, respond, client }) => {
    await ack();
    try {
      const all = await monthSummaries();

      if (!isHR(command.user_id)) {
        const own = await ownRecord(client, command.user_id, all);
        if (!own) return void (await respond(NOT_LINKED));
        await dm(client, command.user_id, missingText(own));
        await respond("Sent to your DM.");
        return;
      }

      const channel = process.env.HR_CHANNEL_ID;
      if (!channel) return void (await respond("HR_CHANNEL_ID is not set in .env"));
      await sendToEveryone(client, all, channel);
      await respond("Done. Summary sent to HR.");
    } catch (error) {
      console.error(error);
      await respond("Could not complete the check. Check the bot terminal.");
    }
  });
}
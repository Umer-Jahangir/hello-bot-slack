import type { App } from "@slack/bolt";
import { monthSummaries, type Summary } from "./attendance";

const format = (s: Summary) =>
  [
    `*${s.name}* (${s.id}), this month`,
    `Present: ${s.present} (late: ${s.late})`,
    `Absent: ${s.absent}`,
    `On leave: ${s.onLeave}`,
    `Half day: ${s.halfDay} | Work from home: ${s.workFromHome}`,
  ].join("\n");

export function registerCommands(app: App) {
  app.command("/attendance", async ({ command, ack, respond }) => {
    await ack(); // Slack shows an error if this takes over 3 seconds
    const query = command.text.trim().toLowerCase();
    if (!query) {
      await respond("Usage: /attendance <employee ID or name>");
      return;
    }
    try {
      const all = await monthSummaries();
      const byId = all.filter((s) => s.id.toLowerCase() === query);
      const matches = byId.length ? byId : all.filter((s) => s.name.toLowerCase().includes(query));
      if (matches.length === 0) await respond(`No active employee matches "${command.text}"`);
      else if (matches.length > 1) {
        await respond(`Several matches, use the ID:\n${matches.map((s) => `• ${s.id}: ${s.name}`).join("\n")}`);
      } else await respond(format(matches[0]));
    } catch (error) {
      console.error(error);
      await respond("Could not read from ERPNext. Check the bot terminal.");
    }
  });

  app.command("/missing-checkins", async ({ ack, respond, client }) => {
    await ack();
    try {
      const lines = (await monthSummaries())
        .filter((s) => s.missing.length > 0)
        .map((s) => `• ${s.name} (${s.id}): ${s.missing.join(", ")}`);
      await client.chat.postMessage({
        channel: "#bot-test",
        text: lines.length
          ? `*Missing check-ins this month (up to yesterday)*\n${lines.join("\n")}`
          : "No missing check-ins this month.",
      });
    } catch (error) {
      console.error(error);
      await respond("Could not post the list. Check the bot terminal.");
    }
  });
}
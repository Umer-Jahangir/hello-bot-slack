// HR side: post the request, handle Approve / Reject, write the result to ERPNext.
import type { App } from "@slack/bolt";

type Client = App["client"];

type Request = {
  name: string;
  employee: string;
  employee_name: string;
  from_date: string;
  explanation: string;
  docstatus: number;
  custom_check_in: string | null;
  custom_check_out: string | null;
  custom_status: string;
};
type Checkin = { log_type: string; time: string };

export async function erp<T>(path: string, init?: RequestInit, query = ""): Promise<T> {
  const { ERP_URL, ERP_API_KEY, ERP_API_SECRET } = process.env;
  const url = `${ERP_URL}/api/resource/${path.split("/").map(encodeURIComponent).join("/")}${query}`;
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `token ${ERP_API_KEY}:${ERP_API_SECRET}`, "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error(`ERPNext ${res.status} on ${path}: ${(await res.text()).slice(0, 500)}`);
  return ((await res.json()) as { data: T }).data;
}

export const find = <T>(doctype: string, filters: unknown[], fields: string[]) =>
  erp<T[]>(doctype, undefined, `?${new URLSearchParams({ filters: JSON.stringify(filters), fields: JSON.stringify(fields) })}`);

const isHR = (userId: string) =>
  (process.env.HR_USER_IDS ?? "").split(",").map((id) => id.trim()).includes(userId);

// ERPNext may return "9:00:00"; normalise to "09:00".
const hhmm = (time: string | null) => (time ? time.split(":").slice(0, 2).map((p) => p.padStart(2, "0")).join(":") : "");

const checkinsOn = (employee: string, date: string) =>
  find<Checkin>(
    "Employee Checkin",
    [["employee", "=", employee], ["time", "between", [`${date} 00:00:00`, `${date} 23:59:59`]]],
    ["log_type", "time"],
  );

const requested = (r: Request) =>
  [["IN", hhmm(r.custom_check_in)], ["OUT", hhmm(r.custom_check_out)]].filter(([, t]) => t) as [string, string][];

const show = (logs: [string, string][]) => logs.map(([type, t]) => `${type} ${t}`).join(", ") || "nothing";

const describe = (r: Request) =>
  `*Correction request ${r.name}*\n${r.employee_name} (${r.employee}), ${r.from_date}\nRequested: ${show(requested(r))}`;

export async function notifyHR(client: Client, name: string) {
  const channel = process.env.HR_CHANNEL_ID;
  if (!channel) throw new Error("HR_CHANNEL_ID is not set");
  const r = await erp<Request>(`Attendance Request/${name}`);
  const recorded = (await checkinsOn(r.employee, r.from_date)).map(
    (c) => [c.log_type, c.time.slice(11, 16)] as [string, string],
  );
  const text = `${describe(r)}\nAlready recorded: ${show(recorded)}\nReason: ${r.explanation}`;
  const button = (label: string, action_id: string, style: "primary" | "danger") => ({
    type: "button" as const,
    text: { type: "plain_text" as const, text: label },
    action_id,
    value: r.name,
    style,
  });

  await client.chat.postMessage({
    channel,
    text,
    blocks: [
      { type: "section", text: { type: "mrkdwn", text: text.replace(/</g, "&lt;") } },
      { type: "actions", elements: [button("Approve", "approve", "primary"), button("Reject", "reject", "danger")] },
    ],
  });
}

// Adds only missing check-ins. Returns what HR must fix by hand.
async function addCheckins(r: Request) {
  const existing = await checkinsOn(r.employee, r.from_date);
  const problems: string[] = [];
  for (const [log_type, time] of requested(r)) {
    const same = existing.filter((c) => c.log_type === log_type);
    if (same.some((c) => c.time.slice(11, 16) === time)) continue;
    if (same.length) {
      problems.push(`${log_type} already recorded at a different time, not changed`);
      continue;
    }
    try {
      await erp("Employee Checkin", {
        method: "POST",
        body: JSON.stringify({ employee: r.employee, log_type, time: `${r.from_date} ${time}:00` }),
      });
    } catch (error) {
      console.error(error);
      problems.push(`${log_type} ${time} could not be saved`);
    }
  }
  return problems;
}

const inProgress = new Set<string>(); // stops double clicks

async function decide(client: Client, clicker: string, name: string, approve: boolean, channel: string, ts: string) {

    console.log("HR DEBUG:", {
    clicker,
    allowedHR: process.env.HR_USER_IDS,
    authorized: isHR(clicker),
    channel,
  });
  
  const whisper = (text: string) => client.chat.postEphemeral({ channel, user: clicker, text });
  if (!isHR(clicker)) return void (await whisper("Only HR can decide requests."));
  if (inProgress.has(name)) return;
  inProgress.add(name);

  try {
    const r = await erp<Request>(`Attendance Request/${name}`);
    if (r.docstatus !== 0 || r.custom_status !== "Pending") {
      return void (await whisper(`This request is already ${r.custom_status}.`));
    }

    const employee = await erp<{ company_email: string }>(`Employee/${r.employee}`);
    const { user } = await client.users.info({ user: clicker });
    if (user?.profile?.email?.toLowerCase() === employee.company_email?.toLowerCase()) {
      return void (await whisper("You can't decide your own request."));
    }

    const status = approve ? "Approved" : "Rejected";
    // Approving submits the request, which marks attendance. A rejected one stays a draft.
    await erp(`Attendance Request/${name}`, {
      method: "PUT",
      body: JSON.stringify(approve ? { custom_status: status, docstatus: 1 } : { custom_status: status }),
    });
    const problems = approve ? await addCheckins(r) : [];

    const result = `${describe(r)}\n*${status}* by <@${clicker}>${problems.length ? `\nFix manually: ${problems.join("; ")}` : ""}`;
    await client.chat.update({ channel, ts, text: result, blocks: [] });

    const { user: requester } = await client.users.lookupByEmail({ email: employee.company_email });
    await client.chat.postMessage({
      channel: requester!.id!,
      text:
        `Your correction request for ${r.from_date} was ${status.toLowerCase()}.` +
        (problems.length ? " Some times still need a manual fix by HR." : ""),
    });
  } catch (error) {
    console.error(error);
    await whisper("Something failed. Check the request in ERPNext and the bot terminal.");
  } finally {
    inProgress.delete(name);
  }
}

export function registerHR(app: App) {
  for (const action of ["approve", "reject"]) {
    app.action(action, async ({ ack, body, client }) => {
      await ack();
      if (body.type !== "block_actions" || !body.channel || !body.message) return;
      const button = body.actions[0];
      if (button.type !== "button" || !button.value) return;
      await decide(client, body.user.id, button.value, action === "approve", body.channel.id, body.message.ts);
    });
  }
}

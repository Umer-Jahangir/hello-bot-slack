import type { App } from "@slack/bolt";
import { todayInPakistan } from "./attendance";
import { checkCorrection, type Correction } from "./rules";
import { erp, find, notifyHR } from "./hr";

type Employee = { name: string; employee_name: string; company: string; date_of_joining: string };
type Client = App["client"];

// The employee comes from the Slack account, never from the form.
async function employeeFor(client: Client, userId: string) {
  const { user } = await client.users.info({ user: userId });
  const email = user?.profile?.email;
  if (!email) return undefined;
  const matches = await find<Employee>(
    "Employee",
    [["company_email", "=", email], ["status", "=", "Active"]],
    ["name", "employee_name", "company", "date_of_joining"],
  );
  return matches.length === 1 ? matches[0] : undefined;
}

const input = (block_id: string, label: string, element: object, optional = false) => ({
  type: "input" as const,
  block_id,
  optional,
  label: { type: "plain_text" as const, text: label },
  element: { action_id: "value", ...element } as any,
});

export function registerCorrection(app: App) {
  app.command("/correction", async ({ command, ack, respond, client }) => {
    await ack();
    const title = { type: "plain_text" as const, text: "Attendance correction" };
    const message = (text: string) => ({
      type: "modal" as const,
      title,
      blocks: [{ type: "section" as const, text: { type: "plain_text" as const, text } }],
    });

    try {
      // trigger_id dies after 3 seconds: open a placeholder first, do slow lookups after.
      const opened = await client.views.open({ trigger_id: command.trigger_id, view: message("Loading...") });
      const view_id = opened.view!.id!;

      try {
        if (!(await employeeFor(client, command.user_id))) {
          await client.views.update({
            view_id,
            view: message("No single employee record is linked to your Slack email. Please contact HR."),
          });
          return;
        }
        await client.views.update({
          view_id,
          view: {
            type: "modal",
            callback_id: "correction",
            title,
            submit: { type: "plain_text", text: "Send to HR" },
            blocks: [
              input("date", "Date", { type: "datepicker" }),
              input("checkIn", "Check-in time", { type: "timepicker" }, true),
              input("checkOut", "Check-out time", { type: "timepicker" }, true),
              input("reason", "Reason", { type: "plain_text_input", multiline: true, max_length: 130 }),
            ],
          },
        });
      } catch (error) {
        console.error(error);
        await client.views.update({ view_id, view: message("Could not load the form. Please contact HR.") });
      }
    } catch (error) {
      console.error(error);
      await respond("Could not open the form. Please try again.");
    }
  });

  app.view("correction", async ({ ack, body, view, client }) => {
    const v = view.state.values;
    const request: Correction = {
      date: v.date.value.selected_date ?? "",
      checkIn: v.checkIn.value.selected_time ?? undefined,
      checkOut: v.checkOut.value.selected_time ?? undefined,
      reason: v.reason.value.value ?? "",
    };

    const problem = checkCorrection(request, todayInPakistan());
    if (problem) return void (await ack({ response_action: "errors", errors: { date: problem } }));
    await ack(); // Slack needs this within 3 seconds, so ERPNext work comes after

    const tell = (text: string) => client.chat.postMessage({ channel: body.user.id, text });
    try {
      const employee = await employeeFor(client, body.user.id);
      if (!employee) return void (await tell("No employee record is linked to your Slack email."));
      if (request.date < employee.date_of_joining) {
        return void (await tell("That date is before your joining date."));
      }

      const pending = await find(
        "Attendance Request",
        [["employee", "=", employee.name], ["from_date", "=", request.date], ["custom_status", "=", "Pending"]],
        ["name"],
      );
      if (pending.length) return void (await tell(`You already have a pending request for ${request.date}.`));

      const saved = await erp<{ name: string }>("Attendance Request", {
        method: "POST",
        body: JSON.stringify({
          employee: employee.name,
          company: employee.company,
          from_date: request.date,
          to_date: request.date,
          reason: "On Duty",
          explanation: request.reason.trim(),
          custom_check_in: request.checkIn,
          custom_check_out: request.checkOut,
          custom_status: "Pending",
        }),
      });

      try {
        await notifyHR(client, saved.name);
      } catch (error) {
        console.error(error);
        return void (await tell(`Your request is saved (${saved.name}) but HR was not notified. Please tell HR.`));
      }
      await tell(`Your correction request for ${request.date} is saved (${saved.name}) and sent to HR.`);
    } catch (error) {
      console.error(error);
      await tell("Your request could not be saved. Please contact HR.");
    }
  });
}

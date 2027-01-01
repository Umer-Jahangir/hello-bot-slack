// Attendance logic only. No Slack code, so it can be tested on its own.

type Employee = {
  name: string;
  employee_name: string;
  company: string;
  company_email: string | null;
  date_of_joining: string;
  holiday_list: string | null;
};
type Attendance = { employee: string; attendance_date: string; status: string; late_entry: number };
type Leave = { employee: string; from_date: string; to_date: string };
type Assignment = { assigned_to: string; holiday_list: string; from_date: string };

export type Summary = {
  id: string;
  name: string;
  email: string | null;
  present: number;
  late: number;
  absent: number;
  onLeave: number;
  halfDay: number;
  workFromHome: number;
  missing: string[];
};

async function erp<T>(path: string, params: Record<string, unknown> = {}): Promise<T> {
  const { ERP_URL, ERP_API_KEY, ERP_API_SECRET } = process.env;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    query.set(key, typeof value === "string" ? value : JSON.stringify(value));
  }
  const res = await fetch(`${ERP_URL}/api/resource/${path}?${query}`, {
    headers: { Authorization: `token ${ERP_API_KEY}:${ERP_API_SECRET}` },
  });
  if (!res.ok) throw new Error(`ERPNext returned ${res.status} for ${path}`);
  return ((await res.json()) as { data: T }).data;
}

const list = <T>(doctype: string, fields: string[], filters: unknown[] = []) =>
  erp<T[]>(encodeURIComponent(doctype), { fields, filters, limit_page_length: "0" });

export const todayInPakistan = () =>
  process.env.REPORT_DATE || // testing only, leave unset normally
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());

const isWeekend = (day: string) => [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay()); // Sun, Sat

// All dates are "YYYY-MM-DD", so plain string comparison orders them correctly.
export async function monthSummaries(today = todayInPakistan()): Promise<Summary[]> {
  const month = today.slice(0, 8);
  const start = `${month}01`;

  // Days before today: today's attendance may not be marked yet.
  const pastDays: string[] = [];
  for (let d = 1; d < Number(today.slice(8)); d++) pastDays.push(month + String(d).padStart(2, "0"));

  const [employees, records, leaves, assignments] = await Promise.all([
    list<Employee>(
      "Employee",
      ["name", "employee_name", "company", "company_email", "date_of_joining", "holiday_list"],
      [["status", "=", "Active"]],
    ),
    list<Attendance>(
      "Attendance",
      ["employee", "attendance_date", "status", "late_entry"],
      [["docstatus", "=", 1], ["attendance_date", "between", [start, today]]],
    ),
    list<Leave>(
      "Leave Application",
      ["employee", "from_date", "to_date"],
      [["docstatus", "=", 1], ["status", "=", "Approved"], ["from_date", "<=", today], ["to_date", ">=", start]],
    ),
    list<Assignment>(
      "Holiday List Assignment",
      ["assigned_to", "holiday_list", "from_date"],
      [["docstatus", "=", 1], ["from_date", "<=", today]],
    ),
  ]);

  // The employee's own assignment wins over the company's.
  const holidayListFor = (e: Employee) => {
    const latest = (who: string) =>
      assignments
        .filter((a) => a.assigned_to === who)
        .sort((a, b) => b.from_date.localeCompare(a.from_date))[0]?.holiday_list;
    const found = latest(e.name) ?? latest(e.company) ?? e.holiday_list;
    if (!found) throw new Error(`No holiday list for ${e.name}`);
    return found;
  };

  const cache = new Map<string, Promise<Set<string>>>();
  const holidaysIn = (name: string) => {
    if (!cache.has(name)) {
      cache.set(
        name,
        erp<{ holidays?: { holiday_date: string }[] }>(`Holiday%20List/${encodeURIComponent(name)}`).then(
          (doc) => new Set((doc.holidays ?? []).map((h) => h.holiday_date)),
        ),
      );
    }
    return cache.get(name)!;
  };

  return Promise.all(
    employees.map(async (e) => {
      const holidays = await holidaysIn(holidayListFor(e));
      const mine = records.filter((r) => r.employee === e.name);
      const recorded = new Set(mine.map((r) => r.attendance_date));
      const onApprovedLeave = (day: string) =>
        leaves.some((l) => l.employee === e.name && l.from_date <= day && day <= l.to_date);
      const count = (status: string) => mine.filter((r) => r.status === status).length;

      return {
        id: e.name,
        name: e.employee_name,
        email: e.company_email,
        present: count("Present"),
        late: mine.filter((r) => r.late_entry).length,
        absent: count("Absent"),
        onLeave: count("On Leave"),
        halfDay: count("Half Day"),
        workFromHome: count("Work From Home"),
        missing: pastDays.filter(
          (day) => day >= e.date_of_joining && !isWeekend(day) && !holidays.has(day) && !recorded.has(day) && !onApprovedLeave(day),
        ),
      };
    }),
  );
}
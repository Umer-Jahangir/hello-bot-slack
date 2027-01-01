// Pure date and time checks for a correction request. No Slack, no ERPNext.

export type Correction = {
  date: string; // YYYY-MM-DD
  checkIn?: string; // HH:MM, 24-hour
  checkOut?: string; // HH:MM, 24-hour
  reason: string;
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const isRealDate = (date: string) => {
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date);
};

const isWeekendDate = (date: string) => [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());

// Returns the problem as a message, or null when the request is valid.
export function checkCorrection(c: Correction, today: string): string | null {
  if (!isRealDate(c.date)) return "Enter a valid date.";
  if (c.date >= today) return "You can only correct a day that has already ended.";
  if (isWeekendDate(c.date)) return "That date is a weekend.";
  if (!c.checkIn && !c.checkOut) return "Enter a check-in time, a check-out time, or both.";
  if ([c.checkIn, c.checkOut].some((t) => t && !TIME.test(t))) return "Use 24-hour time, like 09:30.";
  if (c.checkIn && c.checkOut && c.checkOut <= c.checkIn) return "Check-out must be after check-in.";
  if (!c.reason.trim()) return "Give a reason.";
  return null;
}